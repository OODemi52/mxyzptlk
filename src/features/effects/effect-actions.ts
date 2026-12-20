import {
  ChartBarIcon,
  FadersIcon,
  PowerIcon,
  SlidersHorizontalIcon,
  SpeakerHighIcon,
} from "@phosphor-icons/react/dist/ssr";
import type { ActionMenu } from "@/components/ui/actions/menu";
import { inspectStrip } from "@/features/actions/navigation";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import type { EffectKind } from "@/features/engine/types";
import { enterSends, exitSends } from "@/features/routing/sends-on-faders";
import { presetActions } from "@/features/presets/actions";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { updateSlot } from "./hooks/use-effect-slot";
import { names } from "./rack";

export function openEffect(activeEffect: EffectKind, rackVisible = false) {
  useConsoleStore.setState({ activeTab: "effects", activeMode: null, activeEffect, rackVisible });
}

function sendsActive(index: number) {
  const target = useSelectionStore.getState().selectedTarget;
  return (
    useRoutingStore.getState().sendsOnFaderActive && target.kind === "bus" && target.index === index
  );
}

export function toggleEffectSends(index: number) {
  const routing = useRoutingStore.getState();
  const bus = routing.snapshot?.buses[index];
  const active = sendsActive(index);
  if (!active) {
    if (!bus || bus.to_master) return;
    useSelectionStore.getState().setSelectedTarget({ kind: "bus", index });
    enterSends();
  } else exitSends();
}

// The rack, a slot tab and the meter bridge can all target a return other
// than the currently inspected one. Resolve that exact slot at menu open.
export function effectMenu(kind: EffectKind): ActionMenu {
  const settings = useEngineStore.getState().state?.[kind];
  const index = settings?.bus_index ?? -1;
  const bus = useRoutingStore.getState().snapshot?.buses[index];
  if (!settings || !bus) return { title: "Effect unavailable", items: [] };
  const name = names[kind];
  const target = { kind: "bus", index } as const;
  const setup = !settings.enabled && bus.to_master;
  const faders = sendsActive(index);
  const screen = useConsoleStore.getState();
  const inspecting = screen.activeTab === "effects" && screen.activeEffect === kind;
  const editing = inspecting && !screen.rackVisible;
  return {
    title: name + " · Bus " + (index + 1),
    detail:
      "Return " +
      settings.return_gain_db.toFixed(1) +
      " dB · " +
      (bus.to_master ? "Bus feeds Main LR directly" : settings.enabled ? "On" : "Bypassed"),
    valid: () =>
      useEngineStore.getState().state?.[kind] === settings &&
      useRoutingStore.getState().snapshot?.buses[index] === bus &&
      sendsActive(index) === faders,
    items: [
      {
        label: "Edit " + name,
        icon: SlidersHorizontalIcon,
        disabled: editing,
        run: () => openEffect(kind),
      },
      {
        label: "Inspect in rack",
        disabled: inspecting && screen.rackVisible,
        run: () => openEffect(kind, true),
      },
      {
        label: setup ? "Set up feed bus…" : settings.enabled ? "Bypass return" : "Enable return",
        icon: PowerIcon,
        disabled: setup && editing,
        run: () => {
          if (setup) return openEffect(kind);
          useConsoleStore.setState({ activeEffect: kind });
          updateSlot(kind, { enabled: !settings.enabled });
        },
      },
      {
        label: "Open bus " + (index + 1),
        icon: SpeakerHighIcon,
        divider: true,
        run: () => inspectStrip(target),
      },
      {
        label: "Inspect channel sends",
        run: () => {
          const firstFeed = useRoutingStore
            .getState()
            .snapshot?.channel_routes.findIndex(
              (route) => route.sends[index]?.enabled && route.sends[index].level > 0,
            );
          inspectStrip(target, "sends");
          useConsoleStore.getState().setSendPeerIndex(Math.max(0, firstFeed ?? 0));
        },
      },
      {
        label: faders ? "Exit sends on faders" : "Sends on faders",
        icon: FadersIcon,
        disabled: !faders && bus.to_master,
        run: () => toggleEffectSends(index),
      },
      {
        label: "Open FX meters",
        icon: ChartBarIcon,
        disabled: screen.activeTab === "meters" && screen.activeMeterTab === "fx",
        run: () =>
          useConsoleStore.setState({ activeMode: null, activeTab: "meters", activeMeterTab: "fx" }),
      },
      ...presetActions({ kind: "effect", effect: kind }).map((item, i) =>
        i === 0 ? { ...item, divider: true } : item,
      ),
    ],
  };
}
