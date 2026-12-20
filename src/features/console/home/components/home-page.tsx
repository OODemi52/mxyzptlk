import { menuRef } from "@/components/ui/actions/menu";
import { stripMenu } from "@/features/actions/strip-menu";
import { SignalPath } from "./signal-path";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { useLinkingStore } from "@/features/linking/stores/linking-store";
import { getProcessingStrip, type ProcessingTarget } from "../processing-target";
import { useProcessingTarget } from "../hooks/use-processing-target";
import { useInputMeterState } from "../hooks/use-input-meter-state";
import { useOutputMeterState } from "../hooks/use-output-meter-state";
import { BusSendIndicators } from "./bus-send-indicators";
import { DynamicsHomeOverview } from "./dynamics-home-overview";
import { EqHomeOverview } from "./eq-home-overview";
import { GateHomeOverview } from "./gate-home-overview";
import { BusInputColumn } from "./bus-input-column";
import { MainPage } from "./main-page";
import { LevelBar } from "./level-bar";

function OverviewLevels({ target }: { target: NonNullable<ProcessingTarget> }) {
  const input = useInputMeterState(target.kind === "channel" ? target.index : null);
  const output = useOutputMeterState(target);
  return (
    <div className="grid flex-1 gap-2">
      {target.kind === "channel" && <LevelBar label="Pre fader" reading={input} />}
      <LevelBar
        label={target.kind === "channel" ? "Post fader" : "Bus out"}
        reading={output}
        muted={output.muted}
      />
    </div>
  );
}

export function HomePage() {
  const target = useProcessingTarget();
  const strip = useEngineStore((store) => getProcessingStrip(store.state, target));
  const linked = useLinkingStore(
    (store) =>
      target && store.snapshot?.[target.kind === "bus" ? "buses" : "channels"][target.index],
  );
  const open = useConsoleStore((s) => s.setActiveHomeTab);
  if (!target) return <MainPage />;

  return (
    <div className="strip-overview">
      <SignalPath target={target} />
      <button
        type="button"
        className="screen-block signal-overview"
        ref={menuRef(() => stripMenu(target))}
        data-help="levels"
        title={target.kind === "channel" ? "Open input configuration" : "Open Main routing"}
        onClick={() => open(target.kind === "channel" ? "config" : "main")}
      >
        <OverviewLevels target={target} />
        <span className="signal-flags">
          <span data-active={strip?.polarity_inverted}>Ø</span>
          <span data-active={strip?.eq_bands[0]?.enabled}>LC</span>
          <span data-active={linked}>Link</span>
          <b aria-hidden="true">›</b>
        </span>
      </button>
      <div className="grid min-h-0 grid-cols-2 gap-2">
        <GateHomeOverview target={target} />
        <DynamicsHomeOverview target={target} />
      </div>
      <EqHomeOverview target={target} />
      {target.kind === "channel" ? (
        <BusSendIndicators channelIndex={target.index} />
      ) : (
        <BusInputColumn busIndex={target.index} />
      )}
    </div>
  );
}
