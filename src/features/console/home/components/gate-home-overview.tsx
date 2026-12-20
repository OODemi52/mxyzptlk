import { processorMenu } from "@/features/actions/processing-menu";
import { menuRef } from "@/components/ui/actions/menu";
import { PowerIcon } from "@phosphor-icons/react/dist/ssr";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { GateTransferGraph } from "@/features/console/home/components/gate-transfer-graph";
import { StagePlaceholder } from "@/features/console/home/components/stage-placeholder";
import { useGatePageState } from "@/features/console/home/hooks/use-gate-page-state";
import type { ProcessingTarget } from "../processing-target";

export function GateHomeOverview({ target }: { target: ProcessingTarget }) {
  const gate = useGatePageState(target);

  if (!target || !gate) {
    return <StagePlaceholder label="Gate" className="h-full w-full" />;
  }

  const engine = useEngineStore.getState();
  const toggle =
    target.kind === "channel" ? engine.setChannelExpanderEnabled : engine.setBusExpanderEnabled;
  return (
    <div className="overview-processor" ref={menuRef(() => processorMenu(target, "gate"))}>
      <button
        aria-label="Gate processing"
        type="button"
        className="overview-power"
        aria-pressed={gate.enabled}
        title={gate.enabled ? "Bypass Gate" : "Enable Gate"}
        onClick={() => toggle(target.index, !gate.enabled)}
      >
        <PowerIcon size={14} weight="bold" />
      </button>
      <button
        aria-label="Open Gate"
        type="button"
        className="screen-block graph-overview"
        onClick={() => useConsoleStore.getState().setActiveHomeTab("gate")}
      >
        <span className="screen-caption">
          Gate
          <span>
            {gate.enabled ? `${gate.thresholdDb.toFixed(1)} dB` : "Off"} <b aria-hidden="true">›</b>
          </span>
        </span>

        <div className="min-h-0 flex-1">
          <GateTransferGraph
            enabled={gate.enabled}
            thresholdDb={gate.thresholdDb}
            ratio={gate.ratio}
            rangeDb={gate.rangeDb}
            signalDb={null}
            gateReductionDb={gate.reductionDb}
            overview
          />
        </div>
      </button>
    </div>
  );
}
