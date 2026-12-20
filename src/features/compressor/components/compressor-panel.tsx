import { useEngineStore } from "@/features/engine/stores/engine-store";
import { InputGainKnob } from "@/components/ui/knob/knob";
import { useSelectionStore } from "@/features/selection/stores/selection-store";

const THRESHOLD_MIN = -60;
const THRESHOLD_MAX = 0;
const RATIO_MIN = 1;
const RATIO_MAX = 20;
const ATTACK_MIN = 0.1;
const ATTACK_MAX = 200;
const RELEASE_MIN = 5;
const RELEASE_MAX = 1000;
const MAKEUP_MIN = -12;
const MAKEUP_MAX = 24;
const KNEE_MIN = 0;
const KNEE_MAX = 24;
const SC_HPF_MIN = 0;
const SC_HPF_MAX = 400;

export function CompressorPanel() {
  const selectedTarget = useSelectionStore((store) => store.selectedTarget);
  const channelIndex = selectedTarget.kind === "channel" ? selectedTarget.index : null;
  const busIndex = selectedTarget.kind === "bus" ? selectedTarget.index : null;

  const channel = useEngineStore((store) =>
    channelIndex === null ? null : (store.state?.channels[channelIndex] ?? null),
  );
  const bus = useEngineStore((store) =>
    busIndex === null ? null : (store.state?.buses[busIndex] ?? null),
  );

  const setChannelCompressorThresholdDb = useEngineStore(
    (store) => store.setChannelCompressorThresholdDb,
  );
  const setChannelCompressorRatio = useEngineStore((store) => store.setChannelCompressorRatio);
  const setChannelCompressorAttackMs = useEngineStore(
    (store) => store.setChannelCompressorAttackMs,
  );
  const setChannelCompressorReleaseMs = useEngineStore(
    (store) => store.setChannelCompressorReleaseMs,
  );
  const setChannelCompressorMakeupDb = useEngineStore(
    (store) => store.setChannelCompressorMakeupDb,
  );
  const setChannelCompressorKneeDb = useEngineStore((store) => store.setChannelCompressorKneeDb);
  const setChannelCompressorSidechainHpfHz = useEngineStore(
    (store) => store.setChannelCompressorSidechainHpfHz,
  );

  const setBusCompressorThresholdDb = useEngineStore((store) => store.setBusCompressorThresholdDb);
  const setBusCompressorRatio = useEngineStore((store) => store.setBusCompressorRatio);
  const setBusCompressorAttackMs = useEngineStore((store) => store.setBusCompressorAttackMs);
  const setBusCompressorReleaseMs = useEngineStore((store) => store.setBusCompressorReleaseMs);
  const setBusCompressorMakeupDb = useEngineStore((store) => store.setBusCompressorMakeupDb);
  const setBusCompressorKneeDb = useEngineStore((store) => store.setBusCompressorKneeDb);
  const setBusCompressorSidechainHpfHz = useEngineStore(
    (store) => store.setBusCompressorSidechainHpfHz,
  );

  const compressor = channel ?? bus;
  const targetKind = channel ? "channel" : bus ? "bus" : null;

  const setThreshold = (value: number) => {
    if (targetKind === "channel" && channelIndex !== null) {
      setChannelCompressorThresholdDb(channelIndex, value);
    } else if (targetKind === "bus" && busIndex !== null) {
      setBusCompressorThresholdDb(busIndex, value);
    }
  };

  const setRatio = (value: number) => {
    if (targetKind === "channel" && channelIndex !== null) {
      setChannelCompressorRatio(channelIndex, value);
    } else if (targetKind === "bus" && busIndex !== null) {
      setBusCompressorRatio(busIndex, value);
    }
  };

  const setAttack = (value: number) => {
    if (targetKind === "channel" && channelIndex !== null) {
      setChannelCompressorAttackMs(channelIndex, value);
    } else if (targetKind === "bus" && busIndex !== null) {
      setBusCompressorAttackMs(busIndex, value);
    }
  };

  const setRelease = (value: number) => {
    if (targetKind === "channel" && channelIndex !== null) {
      setChannelCompressorReleaseMs(channelIndex, value);
    } else if (targetKind === "bus" && busIndex !== null) {
      setBusCompressorReleaseMs(busIndex, value);
    }
  };

  const setMakeup = (value: number) => {
    if (targetKind === "channel" && channelIndex !== null) {
      setChannelCompressorMakeupDb(channelIndex, value);
    } else if (targetKind === "bus" && busIndex !== null) {
      setBusCompressorMakeupDb(busIndex, value);
    }
  };

  const setKnee = (value: number) => {
    if (targetKind === "channel" && channelIndex !== null) {
      setChannelCompressorKneeDb(channelIndex, value);
    } else if (targetKind === "bus" && busIndex !== null) {
      setBusCompressorKneeDb(busIndex, value);
    }
  };

  const setSidechainHpf = (value: number) => {
    if (targetKind === "channel" && channelIndex !== null) {
      setChannelCompressorSidechainHpfHz(channelIndex, value);
    } else if (targetKind === "bus" && busIndex !== null) {
      setBusCompressorSidechainHpfHz(busIndex, value);
    }
  };

  if (!compressor) return <p>Select a channel or bus.</p>;
  return (
    <div className="control-deck">
      <div className="encoder-bank">
        <InputGainKnob
          control="compThreshold"
          editable
          value={compressor.compressor_threshold_db}
          min={THRESHOLD_MIN}
          max={THRESHOLD_MAX}
          step={0.1}
          label="Thresh"
          valueDisplay={(value) => `${value.toFixed(1)} dB`}
          valueAriaDisplay={(value) => `${value.toFixed(1)} dB`}
          onChange={setThreshold}
        />
        <InputGainKnob
          control="compRatio"
          editable
          value={compressor.compressor_ratio}
          min={RATIO_MIN}
          max={RATIO_MAX}
          step={0.1}
          label="Ratio"
          valueDisplay={(value) => `${value.toFixed(1)}:1`}
          valueAriaDisplay={(value) => `${value.toFixed(1)}:1`}
          onChange={setRatio}
        />
        <InputGainKnob
          control="compAttack"
          editable
          value={compressor.compressor_attack_ms}
          min={ATTACK_MIN}
          max={ATTACK_MAX}
          step={0.1}
          label="Attack"
          valueDisplay={(value) => `${Number(value.toFixed(1))} ms`}
          valueAriaDisplay={(value) => `${Math.round(value)} ms`}
          onChange={setAttack}
        />
        <InputGainKnob
          control="compRelease"
          editable
          value={compressor.compressor_release_ms}
          min={RELEASE_MIN}
          max={RELEASE_MAX}
          step={5}
          label="Release"
          valueDisplay={(value) => `${Math.round(value)} ms`}
          valueAriaDisplay={(value) => `${Math.round(value)} ms`}
          onChange={setRelease}
        />
        <InputGainKnob
          control="makeup"
          editable
          value={compressor.compressor_makeup_db}
          min={MAKEUP_MIN}
          max={MAKEUP_MAX}
          step={0.1}
          label="Makeup"
          valueDisplay={(value) => `${value.toFixed(1)} dB`}
          valueAriaDisplay={(value) => `${value.toFixed(1)} dB`}
          onChange={setMakeup}
        />
        <InputGainKnob
          control="knee"
          editable
          value={compressor.compressor_knee_db}
          min={KNEE_MIN}
          max={KNEE_MAX}
          step={0.1}
          label="Knee"
          valueDisplay={(value) => `${value.toFixed(1)} dB`}
          valueAriaDisplay={(value) => `${value.toFixed(1)} dB`}
          onChange={setKnee}
        />
        <InputGainKnob
          control="compDetector"
          editable
          value={compressor.compressor_sidechain_hpf_hz}
          min={SC_HPF_MIN}
          max={SC_HPF_MAX}
          step={1}
          label="SC HPF"
          valueDisplay={(value) => (value <= 0 ? "Off" : `${Math.round(value)} Hz`)}
          valueAriaDisplay={(value) => (value <= 0 ? "Off" : `${Math.round(value)} Hz`)}
          onChange={setSidechainHpf}
        />
      </div>
    </div>
  );
}
