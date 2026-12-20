import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { LightbulbIcon, QuestionIcon } from "@phosphor-icons/react/dist/ssr";
import { useOverlays } from "@/components/ui/actions/menu";
import { useHelpStore } from "./help-store";
import { isTopic, topics, type Topic } from "./topics";
import "./help.css";

const tipId = "mixer-control-tip";
const ignoreTips =
  "input:not([type=range]), textarea, [contenteditable], [role=textbox], " +
  "dialog, [role=dialog], [role=alertdialog], [role=menu], [role=listbox]";
function anchorFor(target: EventTarget | null) {
  return target instanceof Element && !target.closest(ignoreTips)
    ? target.closest<HTMLElement>("[data-help], [data-control]")
    : null;
}

function show(anchor: HTMLElement) {
  const { menu, dialog, prompt } = useOverlays.getState();
  if (menu || dialog || prompt || document.activeElement?.closest(ignoreTips)) return;
  const topic = anchor.dataset.help ?? anchor.dataset.control;
  if (isTopic(topic) && anchor.isConnected) useHelpStore.getState().show(anchor, topic);
}

export function TipToggle() {
  const enabled = useHelpStore((s) => s.enabled);
  return (
    <button
      type="button"
      className="tip-toggle"
      aria-label="Control tips"
      title="Control tips · Press ? over a control for help"
      aria-pressed={enabled}
      onClick={({ currentTarget }) => {
        const store = useHelpStore.getState();
        store.setEnabled(!enabled);
        if (!enabled) store.show(currentTarget, "intro");
      }}
    >
      <QuestionIcon size={17} weight={enabled ? "fill" : "bold"} />
    </button>
  );
}

export function ControlTips() {
  const active = useHelpStore((state) => state.active);
  useEffect(() => {
    let timer: number | undefined;
    let pressed = false;
    let hover: HTMLElement | null = null;
    let pointerActive = false;
    const hide = () => {
      clearTimeout(timer);
      useHelpStore.getState().hide();
    };
    const schedule = (node: HTMLElement | null) => {
      hide();
      if (pressed || !node || !useHelpStore.getState().enabled) return;
      timer = window.setTimeout(() => {
        if (!pressed && useHelpStore.getState().enabled) show(node);
      }, 700);
    };
    const over = (event: PointerEvent) => {
      const next = anchorFor(event.target);
      if (next === hover) return;
      hover = next;
      pointerActive = event.pointerType !== "touch" && event.buttons === 0;
      if (pointerActive) schedule(next);
    };
    const out = (event: PointerEvent) => {
      if (event.relatedTarget === null || hover !== anchorFor(event.relatedTarget)) {
        hover = null;
        hide();
      }
    };
    const focus = (event: FocusEvent) => {
      pointerActive = false;
      schedule(anchorFor(event.target));
    };
    const down = () => {
      pressed = true;
      hide();
    };
    const up = () => {
      pressed = false;
    };
    const blur = () => {
      pressed = false;
      hover = null;
      hide();
    };
    const key = (event: KeyboardEvent) => {
      // Sliders prevent the browser's default arrow and page-key behavior.
      // They are still deliberate adjustments, so clear any guide and timer.
      if (
        ["Escape", "Home", "End", "Enter", " "].includes(event.key) ||
        event.key.startsWith("Arrow") ||
        event.key.startsWith("Page")
      ) {
        if (event.key !== "Escape") pointerActive = false;
        hide();
        return;
      }
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return;
      if (event.key !== "?" && event.key !== "F1") return;
      if (event.target instanceof Element && event.target.closest(ignoreTips)) return;
      const anchor = pointerActive && hover?.isConnected ? hover : anchorFor(event.target);
      if (pressed || !anchor?.isConnected) return;
      event.preventDefault();
      hide();
      show(anchor);
    };
    const stop = useOverlays.subscribe(hide);
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    document.addEventListener("keydown", key);
    document.addEventListener("scroll", hide, true);
    window.addEventListener("blur", blur);
    window.addEventListener("resize", hide);
    return () => {
      clearTimeout(timer);
      stop();
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", hide);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
      document.removeEventListener("keydown", key);
      document.removeEventListener("scroll", hide, true);
      window.removeEventListener("blur", blur);
      window.removeEventListener("resize", hide);
    };
  }, []);
  return active ? createPortal(<Tip {...active} />, document.body) : null;
}

function Tip({ anchor, topic }: { anchor: HTMLElement; topic: Topic }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = ref.current!;
    const rect = anchor.getBoundingClientRect();
    const center = (rect.left + rect.right) / 2;
    const left = Math.max(
      10,
      Math.min(center - card.offsetWidth / 2, innerWidth - card.offsetWidth - 10),
    );
    const above = rect.top - card.offsetHeight - 12;
    card.style.left = left + "px";
    card.style.top = (above >= 8 ? above : rect.bottom + 12) + "px";
    card.style.setProperty(
      "--tip-point",
      Math.min(card.offsetWidth - 16, Math.max(16, center - left)) + "px",
    );
    card.dataset.side = above >= 8 ? "top" : "bottom";
    // Keep the tooltip aligned with the whole control, but describe the
    // focused slider, select trigger or shape button inside its wrapper.
    const focused = document.activeElement;
    const control = focused && anchor.contains(focused) ? focused : anchor;
    const old = control.getAttribute("aria-describedby");
    control.setAttribute("aria-describedby", [old, tipId].filter(Boolean).join(" "));
    const observer = new MutationObserver(() => {
      if (!anchor.isConnected) useHelpStore.getState().hide();
    });
    // Only the chain up to the root can detach the anchor. Ignore unrelated
    // live meter text and the rest of the desk while this tip is visible.
    for (let node = anchor.parentElement; node; node = node.parentElement) {
      observer.observe(node, { childList: true });
    }
    return () => {
      observer.disconnect();
      if (old === null) control.removeAttribute("aria-describedby");
      else control.setAttribute("aria-describedby", old);
    };
  }, [anchor, topic]);

  const text = topics[topic];
  return (
    <div id={tipId} role="tooltip" ref={ref} className="control-tip">
      <h3>
        <LightbulbIcon size={17} weight="fill" />
        {text.title}
      </h3>
      <p>{text.what}</p>
      <div>{text.tryIt}</div>
    </div>
  );
}
