import { StripMenuButton } from "@/features/actions/strip-menu-button";
import { StripScribbleLabel } from "@/features/fader-bank/fader/components/strip-scribble-label";
import { MasterMeter } from "@/features/master/components/master-meter";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { getResolvedSelectionIdentity } from "@/features/routing/strip-identity";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { useConsole } from "../hooks/use-console";
import { ConsoleTabs } from "./console-tabs";
import { ConsoleContent } from "./console-content";
import { useMeterTargets } from "../meters/use-meter-targets";

export function Console() {
  const { activeTab, activeMode, setActiveTab, toggleMode } = useConsole();
  const selectedTarget = useSelectionStore((store) => store.selectedTarget);
  const routingSnapshot = useRoutingStore((store) => store.snapshot);
  const selectionIdentity = getResolvedSelectionIdentity(routingSnapshot, selectedTarget);
  useMeterTargets();

  return (
    <section className="console-housing" aria-label="Console">
      <div className="console-screen">
        <ConsoleContent tab={activeTab} mode={activeMode} />
      </div>
      <LiveMasterMeter />
      <div className="console-keys">
        <ConsoleTabs
          activeTab={activeTab}
          activeMode={activeMode}
          onTabChange={setActiveTab}
          onModeToggle={toggleMode}
        />
        <div className="flex flex-col items-center gap-1 text-[0.66rem] font-semibold tracking-wider text-ink-muted">
          <StripMenuButton target={selectedTarget}>
            <StripScribbleLabel
              name={selectionIdentity.name}
              color={selectionIdentity.color}
              icon={selectionIdentity.icon}
            />
          </StripMenuButton>
          {selectionIdentity.secondaryLabel}
        </div>
      </div>
    </section>
  );
}

function LiveMasterMeter() {
  const masterMeter = useEngineStore(
    (store) => store.signal?.levels.master ?? null,
    (a, b) =>
      (a?.left.peak ?? 0) === (b?.left.peak ?? 0) &&
      (a?.left.rms ?? 0) === (b?.left.rms ?? 0) &&
      (a?.right.peak ?? 0) === (b?.right.peak ?? 0) &&
      (a?.right.rms ?? 0) === (b?.right.rms ?? 0),
  );

  return (
    <div
      className="master-bridge"
      data-meter-kind="master"
      tabIndex={0}
      aria-haspopup="menu"
      aria-label="Main LR meter in dBFS"
    >
      <div className="meter-caption">MAIN LR</div>
      <div className="relative min-h-0 flex-1">
        <MasterMeter
          wrapperClassName="console-master-meter"
          className="h-full w-full"
          stereo
          showChannelLabels={false}
          ledCount={41}
          gap={2}
          ledRadius={2}
          padding={0}
          style={{ padding: "0", border: "none", background: "none", borderRadius: 0 }}
          left={masterMeter?.left}
          right={masterMeter?.right}
        />
        <div className="master-scale" aria-hidden="true">
          {[0, -3, -6, -9, -12, -15, -18, -24, -30, -36, -42, -48, -54, -60].map((db) => (
            <span key={db} style={{ top: `${((0.5 - db / 1.5) / 41) * 100}%` }}>
              {db}
            </span>
          ))}
        </div>
      </div>
      <div className="meter-caption flex justify-between">
        <span>L</span>
        <span>dBFS</span>
        <span>R</span>
      </div>
    </div>
  );
}
