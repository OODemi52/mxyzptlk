import { processorMenu } from "@/features/actions/processing-menu";
import { menuRef } from "@/components/ui/actions/menu";
import { PowerIcon } from "@phosphor-icons/react/dist/ssr";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { CompressorTransferGraph } from "@/features/console/home/components/compressor-transfer-graph";
import { StagePlaceholder } from "@/features/console/home/components/stage-placeholder";
import { useCompressorPageState } from "@/features/console/home/hooks/use-compressor-page-state";
import type { ProcessingTarget } from "../processing-target";

export function DynamicsHomeOverview({ target }: { target: ProcessingTarget }) {
  const compressor = useCompressorPageState(target);

  if (!target || !compressor) {
    return <StagePlaceholder label="Dynamics" className="h-full w-full" />;
  }

  const engine = useEngineStore.getState();
  const toggle =
    target.kind === "channel" ? engine.setChannelCompressorEnabled : engine.setBusCompressorEnabled;
  return (
    <div className="overview-processor" ref={menuRef(() => processorMenu(target, "dynamics"))}>
      <button
        aria-label="Dynamics processing"
        type="button"
        className="overview-power"
        aria-pressed={compressor.enabled}
        title={compressor.enabled ? "Bypass Dynamics" : "Enable Dynamics"}
        onClick={() => toggle(target.index, !compressor.enabled)}
      >
        <PowerIcon size={14} weight="bold" />
      </button>
      <button
        aria-label="Open Dynamics"
        type="button"
        className="screen-block graph-overview"
        onClick={() => useConsoleStore.getState().setActiveHomeTab("dynamics")}
      >
        <span className="screen-caption">
          Dynamics
          <span>
            {compressor.enabled ? `${compressor.thresholdDb.toFixed(1)} dB` : "Off"}{" "}
            <b aria-hidden="true">›</b>
          </span>
        </span>

        <div className="min-h-0 flex-1">
          <CompressorTransferGraph
            enabled={compressor.enabled}
            thresholdDb={compressor.thresholdDb}
            ratio={compressor.ratio}
            kneeDb={compressor.kneeDb}
            makeupDb={compressor.makeupDb}
            signalDb={null}
            reductionDb={compressor.reductionDb}
            overview
          />
        </div>
      </button>
    </div>
  );
}
