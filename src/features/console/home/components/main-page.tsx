import { ProcessorSwitch } from "@/components/ui/processor-switch";
import { useAudioIoState } from "@/features/audio-devices/hooks/use-audio-io-state";
import { isProgramOutputRunning } from "@/features/audio-devices/audio-state";
import { LevelBar } from "./level-bar";
import { useConsoleStore } from "@/features/console/stores/console-store";

import { useEngineStore } from "@/features/engine/stores/engine-store";
import { getFixedPairLabel } from "@/features/linking/pairs";
import { useLinkingStore } from "@/features/linking/stores/linking-store";

import type { LevelReading } from "@/features/meter/types/meter";
import { getResolvedSelectionIdentity } from "@/features/routing/strip-identity";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import type { SelectionTarget } from "@/features/selection/stores/selection-store";
import { useChannelSourceActive } from "@/features/routing/hooks/use-channel-source-active";

function applyPan(pan: number) {
  const clamped = Math.min(1, Math.max(-1, pan));
  const panAngle = (clamped + 1) * 0.25 * Math.PI;
  return {
    left: Math.cos(panAngle),
    right: Math.sin(panAngle),
  };
}

function scaleReading(reading: LevelReading | null, gain: number): LevelReading {
  if (!reading || gain <= 0) {
    return { peak: 0, rms: 0 };
  }

  return {
    peak: reading.peak * gain,
    rms: reading.rms * gain,
  };
}

function LimiterStatus() {
  const threshold = useEngineStore((s) => s.state?.master_limiter_threshold_db ?? 0);
  const reduction = useEngineStore((s) => s.signal?.limiter.master_reduction_db ?? 0);
  return (
    <div className="screen-block limiter-status">
      <div className="screen-caption">
        <span>Peak limiter</span>
        <span className="normal-case">
          {threshold >= -0.05 ? "Off" : `Ceiling ${threshold.toFixed(1)} dB`}
        </span>
      </div>
      <div className="flex items-center gap-3 text-xs text-ink-muted">
        Gain reduction
        <div className="level-lane flex-1">
          <div
            style={{
              width: `${Math.min(Math.max(-reduction / 24, 0), 1) * 100}%`,
              background: "#ff766e",
            }}
          />
        </div>
        <span className="font-mono text-ink">{reduction.toFixed(1)} dB</span>
      </div>
    </div>
  );
}

function ProgramPath() {
  const { data } = useAudioIoState();
  const running = isProgramOutputRunning(data);
  return (
    <button
      type="button"
      className="screen-block screen-caption"
      onClick={() =>
        useConsoleStore.setState({
          activeTab: "setup",
          activeSetupTab: "output",
          activeMode: null,
        })
      }
    >
      Program output
      <span className={running ? "normal-case text-emerald-300" : "text-amber-300"}>
        {running
          ? `Running · ${(data?.output_sample_rate ?? data?.engine_sample_rate ?? 0) / 1000} kHz`
          : data?.output_error
            ? "Error"
            : (data?.output_status ?? "Unknown")}{" "}
        ›
      </span>
    </button>
  );
}

function MainSignalMeters({
  selectedTarget,
  routeToMaster,
  pan,
  masterMuted,
}: {
  selectedTarget: SelectionTarget;
  routeToMaster: boolean;
  pan: number;
  masterMuted: boolean;
}) {
  const channelActive = useChannelSourceActive(
    selectedTarget.kind === "channel" ? selectedTarget.index : null,
  );
  const channelReading = useEngineStore((store) =>
    selectedTarget.kind === "channel" && channelActive
      ? (store.signal?.levels.post_fader_channels[selectedTarget.index] ?? null)
      : null,
  );
  const busReading = useEngineStore((store) =>
    selectedTarget.kind === "bus"
      ? (store.signal?.levels.buses[selectedTarget.index] ?? null)
      : null,
  );
  const masterReading = useEngineStore((store) => store.signal?.levels.master ?? null);
  const panGains = applyPan(pan);
  const leftReading =
    selectedTarget.kind === "channel"
      ? scaleReading(channelReading, routeToMaster ? panGains.left : 0)
      : selectedTarget.kind === "bus"
        ? scaleReading(busReading, routeToMaster ? panGains.left : 0)
        : (masterReading?.left ?? { peak: 0, rms: 0 });
  const rightReading =
    selectedTarget.kind === "channel"
      ? scaleReading(channelReading, routeToMaster ? panGains.right : 0)
      : selectedTarget.kind === "bus"
        ? scaleReading(busReading, routeToMaster ? panGains.right : 0)
        : (masterReading?.right ?? { peak: 0, rms: 0 });
  const muted = selectedTarget.kind === "master" ? masterMuted : !routeToMaster;

  return (
    <div className="stereo-pair">
      <LevelBar label="Left" reading={leftReading} muted={muted} />
      <LevelBar label="Right" reading={rightReading} muted={muted} />
      <div className="stereo-scale">
        {[0, 10, 20, 30, 40, 50, 60].map((tick) => (
          <span key={tick}>{tick - 60}</span>
        ))}
      </div>
    </div>
  );
}

export function MainPage() {
  const selectedTarget = useSelectionStore((store) => store.selectedTarget);
  const routingSnapshot = useRoutingStore((store) => store.snapshot);
  const setRouteToMaster = useRoutingStore((store) => store.setRouteToMaster);
  const setBusToMaster = useRoutingStore((store) => store.setBusToMaster);
  const setChannelLinked = useLinkingStore((store) => store.setChannelLinked);
  const setBusLinked = useLinkingStore((store) => store.setBusLinked);
  const channelLinks = useLinkingStore((store) => store.snapshot?.channels ?? []);
  const busLinks = useLinkingStore((store) => store.snapshot?.buses ?? []);
  const selectionIdentity = getResolvedSelectionIdentity(routingSnapshot, selectedTarget);

  const channel = useEngineStore((store) =>
    selectedTarget.kind === "channel"
      ? (store.state?.channels[selectedTarget.index] ?? null)
      : null,
  );
  const bus = useEngineStore((store) =>
    selectedTarget.kind === "bus" ? (store.state?.buses[selectedTarget.index] ?? null) : null,
  );
  const masterGainDb = useEngineStore((store) => store.state?.master_gain_db ?? 0);
  const masterMuted = useEngineStore((store) => store.state?.master_muted ?? false);
  const routeToMaster =
    selectedTarget.kind === "channel"
      ? (routingSnapshot?.channel_routes[selectedTarget.index]?.to_master ?? false)
      : selectedTarget.kind === "bus"
        ? (routingSnapshot?.buses[selectedTarget.index]?.to_master ?? false)
        : true;

  const pan =
    selectedTarget.kind === "channel"
      ? (channel?.pan ?? 0)
      : selectedTarget.kind === "bus"
        ? (bus?.pan ?? 0)
        : 0;
  const linked =
    selectedTarget.kind === "channel"
      ? (channelLinks[selectedTarget.index] ?? false)
      : selectedTarget.kind === "bus"
        ? (busLinks[selectedTarget.index] ?? false)
        : false;
  const pairLabel =
    selectedTarget.kind === "channel"
      ? getFixedPairLabel(selectedTarget.index, channelLinks.length)
      : selectedTarget.kind === "bus"
        ? getFixedPairLabel(selectedTarget.index, busLinks.length)
        : null;

  const sliderValue =
    selectedTarget.kind === "channel"
      ? (channel?.gain_db ?? 0)
      : selectedTarget.kind === "bus"
        ? (bus?.gain_db ?? 0)
        : masterGainDb;

  const master = selectedTarget.kind === "master";
  return (
    <div className="main-dashboard">
      <div className="screen-block flex min-h-0 flex-col gap-3">
        <div className="screen-caption">
          <span className="truncate">
            {master ? "Stereo mix" : `${selectionIdentity.name} → Main LR`}
          </span>
          <span className={masterMuted ? "text-red-300" : "normal-case text-amber-300"}>
            {masterMuted ? "Master muted" : `${sliderValue.toFixed(1)} dB`}
          </span>
        </div>
        <MainSignalMeters
          selectedTarget={selectedTarget}
          routeToMaster={routeToMaster}
          pan={pan}
          masterMuted={masterMuted}
        />
        <div className="flex justify-between gap-2 text-[0.67rem] text-ink-muted">
          <span>{master ? "Main LR output" : "Estimated contribution after pan"}</span>
          <span>RMS · Peak in dBFS</span>
        </div>
      </div>
      {master ? (
        <>
          <LimiterStatus />
          <ProgramPath />
        </>
      ) : (
        <div className="screen-block grid grid-cols-2 gap-2">
          <div className="screen-caption col-span-2">
            <span>Stereo routing</span>
            <span>
              Pan ·{" "}
              {Math.abs(pan) < 0.01
                ? "Center"
                : `${Math.round(Math.abs(pan) * 100)}${pan < 0 ? "L" : "R"}`}
            </span>
          </div>
          <ProcessorSwitch
            showLabel
            label={"Link " + (pairLabel ?? "pair")}
            enabled={linked}
            disabled={pairLabel === null}
            onChange={(next) => {
              if (selectedTarget.kind === "channel") setChannelLinked(selectedTarget.index, next);
              else setBusLinked(selectedTarget.index, next);
            }}
          />
          <ProcessorSwitch
            showLabel
            label="Main LR"
            enabled={routeToMaster}
            onChange={(next) => {
              if (selectedTarget.kind === "channel") setRouteToMaster(selectedTarget.index, next);
              else setBusToMaster(selectedTarget.index, next);
            }}
          />
        </div>
      )}
    </div>
  );
}
