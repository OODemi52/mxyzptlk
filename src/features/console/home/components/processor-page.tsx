import { stripTitle } from "@/features/actions/navigation";
import { processorMenu } from "@/features/actions/processing-menu";
import { menuRef } from "@/components/ui/actions/menu";
import { NumericReadout } from "@/components/ui/knob/numeric-readout";
import { ProcessorSwitch } from "@/components/ui/processor-switch";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useChannelSourceActive } from "@/features/routing/hooks/use-channel-source-active";
import { getProcessingReduction, getProcessingStrip } from "../processing-target";
import { useProcessingTarget } from "../hooks/use-processing-target";
import { ProcessingMeter } from "./processing-meter";
import { GateTransferGraph } from "./gate-transfer-graph";
import { CompressorTransferGraph } from "./compressor-transfer-graph";

export function ProcessorPage({ gate = false }: { gate?: boolean }) {
  const target = useProcessingTarget();
  const active = useChannelSourceActive(target?.kind === "channel" ? target.index : null);
  const strip = useEngineStore((s) => getProcessingStrip(s.state, target));
  const reduction = useEngineStore((s) =>
    getProcessingReduction(s.signal, target, gate ? "expander" : "compressor", active),
  );
  if (!target || !strip) return <p>Select a channel or bus.</p>;
  const ch = target.kind === "channel";
  const isOn = gate ? strip.expander_enabled : strip.compressor_enabled;
  const mode = gate ? strip.expander_detector_mode : strip.compressor_detector_mode;
  const threshold = gate ? strip.expander_threshold_db : strip.compressor_threshold_db;
  const store = useEngineStore.getState();
  const setOn = gate
    ? ch
      ? store.setChannelExpanderEnabled
      : store.setBusExpanderEnabled
    : ch
      ? store.setChannelCompressorEnabled
      : store.setBusCompressorEnabled;
  const setThreshold = gate
    ? ch
      ? store.setChannelExpanderThresholdDb
      : store.setBusExpanderThresholdDb
    : ch
      ? store.setChannelCompressorThresholdDb
      : store.setBusCompressorThresholdDb;
  const setDetector = gate
    ? ch
      ? store.setChannelExpanderDetectorMode
      : store.setBusExpanderDetectorMode
    : ch
      ? store.setChannelCompressorDetectorMode
      : store.setBusCompressorDetectorMode;
  const name = gate ? "Gate" : "Compressor";
  const props = {
    enabled: isOn,
    thresholdDb: threshold,
    signalDb: null,
    onThreshold: (n: number) => setThreshold(target.index, n),
  };
  return (
    <div
      className="processor-view"
      ref={menuRef(() => processorMenu(target, gate ? "gate" : "dynamics"))}
    >
      <div className="processor-head">
        <strong>{name}</strong>
        <ProcessorSwitch
          enabled={isOn}
          label={name}
          onChange={(next) => setOn(target.index, next)}
        />
        <span>Detector</span>
        <div className="detector-mode" data-help="detector" role="group" aria-label="Detector mode">
          {(["Peak", "Rms"] as const).map((choice) => (
            <button
              key={choice}
              type="button"
              aria-pressed={mode === choice}
              onClick={() => setDetector(target.index, choice)}
            >
              {choice === "Rms" ? "RMS" : choice}
            </button>
          ))}
        </div>
      </div>
      <div className="processor-graph" key={target.kind + target.index}>
        <ProcessingMeter target={target} />
        {gate ? (
          <GateTransferGraph
            {...props}
            ratio={strip.expander_ratio}
            rangeDb={strip.expander_range_db}
            gateReductionDb={reduction}
          />
        ) : (
          <CompressorTransferGraph
            {...props}
            ratio={strip.compressor_ratio}
            kneeDb={strip.compressor_knee_db}
            makeupDb={strip.compressor_makeup_db}
            reductionDb={reduction}
          />
        )}
      </div>
      <div className="processor-scale">
        <span>{ch ? "Pre-fader" : "Bus out"} · dBFS</span>
        <span>
          Threshold{" "}
          <NumericReadout
            key={target.kind + target.index + name}
            control={gate ? "gateThreshold" : "compThreshold"}
            label="Threshold"
            detail={stripTitle(target)}
            text={threshold.toFixed(1) + " dB"}
            disabled={false}
            entry={{
              min: gate ? -80 : -60,
              max: 0,
              value: threshold,
              commit: (n) => props.onThreshold(Math.round(n * 10) / 10),
            }}
          />
        </span>
        <span>
          Reduction <strong>{reduction.toFixed(1)} dB</strong>
        </span>
      </div>
    </div>
  );
}
