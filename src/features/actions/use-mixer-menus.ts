import { useInputDeviceStore } from "@/features/audio-devices/stores/input-device-store";
import { useOutputDeviceStore } from "@/features/audio-devices/stores/output-device-store";
import { useDiagnosticsStore } from "@/features/audio-devices/stores/diagnostics-store";
import { meterMenu } from "./strip-menu";
import { useEffect } from "react";
import {
  closeMenu,
  findOwner,
  openMenu,
  useOverlays,
  type MenuRequest,
} from "@/components/ui/actions/menu";
import { useConsoleStore } from "../console/stores/console-store";
import { useFaderBankStore } from "../fader-bank/stores/fader-bank-store";
import { useSelectionStore } from "../selection/stores/selection-store";
import { useLinkingStore } from "../linking/stores/linking-store";
import { useRoutingStore } from "../routing/stores/routing-store";
import { useEqUiStore } from "../eq/stores/eq-ui-store";
import { areWritesPaused, subscribeMixChanges } from "@/services/latest-write";

const textEntry =
  "input:not([type=range]), textarea, [contenteditable], [role=textbox], [role=combobox]";

function resolve(event: Event) {
  const element = event.target;
  if (
    !(element instanceof Element) ||
    element.closest(textEntry) ||
    element.closest("dialog, [role=menu]")
  )
    return;
  if (element.closest("[data-meter-kind]")) {
    return {
      build: (request: MenuRequest) => meterMenu(element, request.clientX),
      target: element,
    };
  }
  const owner = findOwner(element);
  if (!owner) return;
  return { ...owner, target: element };
}

// A context click must never enter a slider gesture or bubble into a mute key.
export function useMixerMenus() {
  useEffect(() => {
    let drag: number | null = null;
    const show = (event: Event, point: Pick<MenuRequest, "clientX" | "clientY"> = {}) => {
      const found = resolve(event);
      if (!found) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (drag !== null || useOverlays.getState().menu) return;
      const spec = found.build({ target: found.target, ...point });
      if (spec) openMenu(spec, found.target, point.clientX, point.clientY);
    };

    const pointerDown = (event: PointerEvent) => {
      if (event.button === 0 && !event.ctrlKey) {
        if (
          event.target instanceof Element &&
          !event.target.closest(textEntry) &&
          event.target.closest("[role=slider], .slider, input[type=range], [data-gesture]")
        ) {
          // A gesture started against a stale desk must not wake up after an
          // automatic refresh and overwrite the freshly loaded mix.
          if (areWritesPaused()) {
            event.preventDefault();
            event.stopImmediatePropagation();
            return;
          }
          drag = event.pointerId;
        }
        return;
      }
      if (event.button === 0 && event.ctrlKey) {
        show(event, { clientX: event.clientX, clientY: event.clientY });
      } else if (event.button === 2 && resolve(event)) {
        event.stopImmediatePropagation();
      }
    };
    const pointerEnd = (event: PointerEvent) => {
      if (event.pointerId === drag) drag = null;
    };
    const blur = () => {
      drag = null;
    };
    const blockClick = (event: MouseEvent) => {
      if ((event.button === 2 || event.ctrlKey) && resolve(event)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    const openAtPointer = (event: MouseEvent) =>
      show(event, { clientX: event.clientX, clientY: event.clientY });
    const key = (event: KeyboardEvent) => {
      if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) show(event);
    };
    document.addEventListener("pointerdown", pointerDown, true);
    document.addEventListener("pointerup", pointerEnd, true);
    document.addEventListener("pointercancel", pointerEnd, true);
    document.addEventListener("mousedown", blockClick, true);
    document.addEventListener("click", blockClick, true);
    document.addEventListener("contextmenu", openAtPointer, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("blur", blur);

    const cancel = () => closeMenu(false);
    const unsubscribe = [
      useFaderBankStore.subscribe(cancel),
      useConsoleStore.subscribe(cancel),
      useSelectionStore.subscribe(cancel),
      useEqUiStore.subscribe(cancel),
      useLinkingStore.subscribe(cancel),
      useInputDeviceStore.subscribe((next, prev) => {
        if (next.selectedDeviceId !== prev.selectedDeviceId || next.isChanging !== prev.isChanging)
          cancel();
      }),
      useOutputDeviceStore.subscribe((next, prev) => {
        if (!useOverlays.getState().menu) return;
        if (
          next.selectedDeviceId !== prev.selectedDeviceId ||
          next.isChanging !== prev.isChanging ||
          next.devices.length !== prev.devices.length ||
          next.devices.some(
            (d, i) =>
              d.id !== prev.devices[i].id ||
              d.name !== prev.devices[i].name ||
              d.is_default !== prev.devices[i].is_default,
          )
        )
          cancel();
      }),
      useDiagnosticsStore.subscribe(({ sample: a }, { sample: b }) => {
        if (
          a?.selected_monitor_device_id !== b?.selected_monitor_device_id ||
          a?.output_status !== b?.output_status ||
          a?.monitor_status !== b?.monitor_status
        )
          cancel();
      }),
      useRoutingStore.subscribe((next, prev) => {
        if (next.sendsOnFaderActive !== prev.sendsOnFaderActive) cancel();
      }),
      subscribeMixChanges(cancel),
    ];
    return () => {
      document.removeEventListener("pointerdown", pointerDown, true);
      document.removeEventListener("pointerup", pointerEnd, true);
      document.removeEventListener("pointercancel", pointerEnd, true);
      document.removeEventListener("mousedown", blockClick, true);
      document.removeEventListener("click", blockClick, true);
      document.removeEventListener("contextmenu", openAtPointer, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", blur);
      unsubscribe.forEach((stop) => stop());
    };
  }, []);
}
