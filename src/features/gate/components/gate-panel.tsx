import { useEngineStore } from "@/features/engine/stores/engine-store";
import { InputGainKnob } from "@/components/ui/knob/knob";
import { useSelectionStore } from "@/features/selection/stores/selection-store";

const THRESHOLD_MIN = -80;
const THRESHOLD_MAX = 0;
const RATIO_MIN = 1;
const RATIO_MAX = 20;
const ATTACK_MIN = 0.1;
const ATTACK_MAX = 200;
const HOLD_MIN = 0;
const HOLD_MAX = 500;
const RELEASE_MIN = 5;
const RELEASE_MAX = 1500;
const RANGE_MIN = 0;
const RANGE_MAX = 80;
const SC_HPF_MIN = 0;
const SC_HPF_MAX = 400;

export function GatePanel() {
  const selectedTarget = useSelectionStore((store) => store.selectedTarget);
  const channelIndex = selectedTarget.kind === "channel" ? selectedTarget.index : null;
  const busIndex = selectedTarget.kind === "bus" ? selectedTarget.index : null;

  const channel = useEngineStore((store) =>
    channelIndex === null ? null : (store.state?.channels[channelIndex] ?? null),
  );
  const bus = useEngineStore((store) =>
    busIndex === null ? null : (store.state?.buses[busIndex] ?? null),
  );

  const setChannelExpanderThresholdDb = useEngineStore(
    (store) => store.setChannelExpanderThresholdDb,
  );
  const setChannelExpanderRatio = useEngineStore((store) => store.setChannelExpanderRatio);
  const setChannelExpanderAttackMs = useEngineStore((store) => store.setChannelExpanderAttackMs);
  const setChannelExpanderHoldMs = useEngineStore((store) => store.setChannelExpanderHoldMs);
  const setChannelExpanderReleaseMs = useEngineStore((store) => store.setChannelExpanderReleaseMs);
  const setChannelExpanderRangeDb = useEngineStore((store) => store.setChannelExpanderRangeDb);
  const setChannelExpanderSidechainHpfHz = useEngineStore(
    (store) => store.setChannelExpanderSidechainHpfHz,
  );

  const setBusExpanderThresholdDb = useEngineStore((store) => store.setBusExpanderThresholdDb);
  const setBusExpanderRatio = useEngineStore((store) => store.setBusExpanderRatio);
  const setBusExpanderAttackMs = useEngineStore((store) => store.setBusExpanderAttackMs);
  const setBusExpanderHoldMs = useEngineStore((store) => store.setBusExpanderHoldMs);
  const setBusExpanderReleaseMs = useEngineStore((store) => store.setBusExpanderReleaseMs);
  const setBusExpanderRangeDb = useEngineStore((store) => store.setBusExpanderRangeDb);
  const setBusExpanderSidechainHpfHz = useEngineStore(
    (store) => store.setBusExpanderSidechainHpfHz,
  );

  const expander = channel ?? bus;
  const targetKind = channel ? "channel" : bus ? "bus" : null;

  const setThreshold = (value: number) => {
    if (targetKind === "channel" && channelIndex !== null) {
      setChannelExpanderThresholdDb(channelIndex, value);
    } else if (targetKind === "bus" && busIndex !== null) {
      setBusExpanderThresholdDb(busIndex, value);
    }
  };

  const setRatio = (value: number) => {
    if (targetKind === "channel" && channelIndex !== null) {
      setChannelExpanderRatio(channelIndex, value);
    } else if (targetKind === "bus" && busIndex !== null) {
      setBusExpanderRatio(busIndex, value);
    }
  };

  const setAttack = (value: number) => {
    if (targetKind === "channel" && channelIndex !== null) {
      setChannelExpanderAttackMs(channelIndex, value);
    } else if (targetKind === "bus" && busIndex !== null) {
      setBusExpanderAttackMs(busIndex, value);
    }
  };

  const setHold = (value: number) => {
    if (targetKind === "channel" && channelIndex !== null) {
      setChannelExpanderHoldMs(channelIndex, value);
    } else if (targetKind === "bus" && busIndex !== null) {
      setBusExpanderHoldMs(busIndex, value);
    }
  };

  const setRelease = (value: number) => {
    if (targetKind === "channel" && channelIndex !== null) {
      setChannelExpanderReleaseMs(channelIndex, value);
    } else if (targetKind === "bus" && busIndex !== null) {
      setBusExpanderReleaseMs(busIndex, value);
    }
  };

  const setRange = (value: number) => {
    if (targetKind === "channel" && channelIndex !== null) {
      setChannelExpanderRangeDb(channelIndex, value);
    } else if (targetKind === "bus" && busIndex !== null) {
      setBusExpanderRangeDb(busIndex, value);
    }
  };

  const setSidechainHpf = (value: number) => {
    if (targetKind === "channel" && channelIndex !== null) {
      setChannelExpanderSidechainHpfHz(channelIndex, value);
    } else if (targetKind === "bus" && busIndex !== null) {
      setBusExpanderSidechainHpfHz(busIndex, value);
    }
  };

  if (!expander) return <p>Select a channel or bus.</p>;
  return (
    <div className="control-deck">
      <div className="encoder-bank">
        <InputGainKnob
          control="gateThreshold"
          editable
          value={expander.expander_threshold_db}
          min={THRESHOLD_MIN}
          max={THRESHOLD_MAX}
          step={0.1}
          label="Thresh"
          valueDisplay={(value) => `${value.toFixed(1)} dB`}
          valueAriaDisplay={(value) => `${value.toFixed(1)} dB`}
          onChange={setThreshold}
        />
        <InputGainKnob
          control="gateRatio"
          editable
          value={expander.expander_ratio}
          min={RATIO_MIN}
          max={RATIO_MAX}
          step={0.1}
          label="Ratio"
          valueDisplay={(value) => `${value.toFixed(1)}:1`}
          valueAriaDisplay={(value) => `${value.toFixed(1)}:1`}
          onChange={setRatio}
        />
        <InputGainKnob
          control="gateAttack"
          editable
          value={expander.expander_attack_ms}
          min={ATTACK_MIN}
          max={ATTACK_MAX}
          step={0.1}
          label="Attack"
          valueDisplay={(value) => `${Number(value.toFixed(1))} ms`}
          valueAriaDisplay={(value) => `${Math.round(value)} ms`}
          onChange={setAttack}
        />
        <InputGainKnob
          control="gateHold"
          editable
          value={expander.expander_hold_ms}
          min={HOLD_MIN}
          max={HOLD_MAX}
          step={5}
          label="Hold"
          valueDisplay={(value) => `${Math.round(value)} ms`}
          valueAriaDisplay={(value) => `${Math.round(value)} ms`}
          onChange={setHold}
        />
        <InputGainKnob
          control="gateRelease"
          editable
          value={expander.expander_release_ms}
          min={RELEASE_MIN}
          max={RELEASE_MAX}
          step={5}
          label="Release"
          valueDisplay={(value) => `${Math.round(value)} ms`}
          valueAriaDisplay={(value) => `${Math.round(value)} ms`}
          onChange={setRelease}
        />
        <InputGainKnob
          control="gateRange"
          editable
          value={expander.expander_range_db}
          min={RANGE_MIN}
          max={RANGE_MAX}
          step={1}
          label="Range"
          valueDisplay={(value) => `${Math.round(value)} dB`}
          valueAriaDisplay={(value) => `${Math.round(value)} dB`}
          onChange={setRange}
        />
        <InputGainKnob
          control="gateDetector"
          editable
          value={expander.expander_sidechain_hpf_hz}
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
