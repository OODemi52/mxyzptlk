import { ControlScope } from "@/components/ui/knob/context";
import { menuRef, openMenu } from "@/components/ui/actions/menu";
import { selectionActions } from "@/features/actions/utility-menu";
import { useMonitorPicker } from "@/features/audio-devices/components/use-monitor-picker";
import { TipToggle } from "@/features/help/control-tips";
import { EffectControls } from "@/features/effects/components/effect-controls";
import { names } from "@/features/effects/rack";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { useState, type ReactNode } from "react";
import { useConsole } from "@/features/console/hooks/use-console";
import { CompressorPanel } from "@/features/compressor/components/compressor-panel";
import {
  DotsThreeIcon,
  HeadphonesIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react/dist/ssr";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { getResolvedSelectionIdentity } from "@/features/routing/strip-identity";
import { LedButton } from "@/components/ui/button/led-button";

import { EqControls } from "@/features/eq/components/eq-controls";
import { GatePanel } from "@/features/gate/components/gate-panel";
import { MuteGroupQuickPanel } from "@/features/mute-groups/components/mute-group-quick-panel";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { getInspectorContext, type InspectorContext } from "../context";
import { InputControls } from "./input-controls";
import { MixControls } from "./mix-controls";
import { MonitorControls } from "./monitor-controls";
import { MuteGroupControls } from "./mute-group-controls";
import { SendControls } from "./send-controls";

export function Inspector() {
  const { activeTab, activeMode, activeHomeTab } = useConsole();
  const target = useSelectionStore((store) => store.selectedTarget);
  const context = getInspectorContext(activeTab, activeMode, activeHomeTab, target.kind);
  const slot = useConsoleStore((s) => s.activeEffect);
  const key = [
    slot,
    activeTab,
    activeMode,
    activeHomeTab,
    target.kind,
    target.kind !== "master" && target.index,
  ].join("-");
  return (
    <section className="inspector" aria-label="Inspector">
      <InspectorDetail key={key} context={context} />
      <MuteGroupQuickPanel />
    </section>
  );
}

const titles: Record<InspectorContext, string> = {
  effects: "Effects",
  mix: "Mix",
  input: "Input & filters",
  gate: "Gate / expander",
  dynamics: "Compressor",
  eq: "Equalizer",
  sends: "Send",
  monitor: "Monitor",
  recording: "Recording monitor",
  "mute-groups": "Mute groups",
};

function InspectorDetail({ context }: { context: InspectorContext }) {
  const slot = useConsoleStore((s) => s.activeEffect);
  const title = context === "effects" ? names[slot] + " return" : titles[context];
  const [listen, setListen] = useState(false);
  const target = useSelectionStore((store) => store.selectedTarget);
  const routing = useRoutingStore((store) => store.snapshot);
  const identity = getResolvedSelectionIdentity(routing, target);
  const monitoring = context === "recording" || context === "monitor";
  const stripContext = !monitoring && context !== "mute-groups" && context !== "effects";

  const scope =
    listen || monitoring
      ? "Monitor"
      : stripContext
        ? identity.secondaryLabel + " · " + identity.name
        : title;
  const { build: monitorActions } = useMonitorPicker();
  const actions = listen || monitoring ? monitorActions : selectionActions;

  let detailContent: ReactNode;

  if (listen || monitoring) {
    detailContent = <MonitorControls />;
  } else if (context === "effects") {
    detailContent = <EffectControls />;
  } else if (context === "gate") {
    detailContent = <GatePanel />;
  } else if (context === "dynamics") {
    detailContent = <CompressorPanel />;
  } else if (context === "eq") {
    detailContent = <EqControls />;
  } else if (context === "input" && target.kind === "channel") {
    detailContent = <InputControls index={target.index} />;
  } else if (context === "sends") {
    detailContent = <SendControls target={target} />;
  } else if (context === "mute-groups") {
    detailContent = <MuteGroupControls />;
  } else {
    detailContent = <MixControls />;
  }

  return (
    <div className="inspector-detail">
      <div
        className="inspector-heading"
        ref={context !== "mute-groups" || listen ? menuRef(actions) : undefined}
      >
        <SlidersHorizontalIcon size={18} weight="bold" />
        <h2>{listen ? "Monitor" : title}</h2>
        {stripContext && !listen && (
          <>
            <span>{identity.secondaryLabel}</span>
            <strong className="truncate">{identity.name}</strong>
          </>
        )}
        <TipToggle />
        {(listen || context !== "mute-groups") && (
          <button
            type="button"
            className="inspector-actions"
            aria-label="Inspector actions"
            aria-haspopup="menu"
            title="Actions for this section · Shift F10"
            onClick={(event) => openMenu(actions(), event.currentTarget)}
          >
            <DotsThreeIcon size={17} weight="bold" />
          </button>
        )}
        {!monitoring && (
          <LedButton
            led="amber"
            isLit={listen}
            isToggle
            size="sm"
            className="h-7 shrink-0 px-3"
            title={listen ? "Back to " + title : "Monitor"}
            onPress={() => setListen(!listen)}
          >
            <HeadphonesIcon size={14} /> {listen ? "Back" : "Monitor"}
          </LedButton>
        )}
      </div>
      <div
        className="inspector-body"
        key={stripContext ? target.kind + ("index" in target ? target.index : "") : context}
      >
        <ControlScope value={scope}>{detailContent}</ControlScope>
      </div>
    </div>
  );
}
