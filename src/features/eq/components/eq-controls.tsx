import { stripTitle } from "@/features/actions/navigation";
import { eqBandMenu } from "@/features/actions/processing-menu";
import { menuRef } from "@/components/ui/actions/menu";
import { InputGainKnob } from "@/components/ui/knob/knob";
import { useEqUiStore } from "../stores/eq-ui-store";
import { BAND_COLORS, BAND_LABELS } from "../constants";
import {
  EQ_MIN_GAIN,
  EQ_MAX_GAIN,
  EQ_MIN_Q,
  EQ_MAX_Q,
  ratioAt,
  frequencyAt,
  frequencyRange,
  hasGain,
  hasQ,
} from "../response";
import { useEqTarget } from "../hooks/use-eq-target";
import { editBand } from "../edit";
import { MID_BAND_TYPES, BAND_TYPES, bandIcon } from "../icons/band-types";
import { ProcessorSwitch } from "@/components/ui/processor-switch";

export function EqControls() {
  const target = useEqTarget();
  const index = useEqUiStore((s) => s.selectedBandIndex);
  const band = target?.bands[index];
  if (!target || !band) return <p>Select a channel or bus to edit EQ.</p>;
  const type = band.band_type;
  const [min, max] = frequencyRange(index);
  const label = BAND_LABELS[index];
  const detail = stripTitle(target) + " · " + label;
  const choices = index !== 0 && index !== 5;
  const gain = hasGain(type);
  const q = hasQ(type);
  return (
    <div className="control-deck">
      <div className="control-row">
        <div className="eq-types" ref={menuRef(() => eqBandMenu(target, index))}>
          <div className="flex items-center justify-between gap-1">
            <strong style={{ color: BAND_COLORS[index] }}>{label}</strong>
            <ProcessorSwitch
              label={label}
              enabled={band.enabled}
              onChange={(enabled) => editBand(target, index, { enabled })}
            />
          </div>
          <div className="eq-shape">
            {bandIcon(type)} {BAND_TYPES.find((b) => b.value === type)?.label}
          </div>
          {choices && (
            <div className="shape-choices" data-help="shape" role="group" aria-label="Filter shape">
              {MID_BAND_TYPES.map((b) => (
                <button
                  type="button"
                  title={b.label}
                  key={b.value}
                  aria-label={b.label}
                  aria-pressed={type === b.value}
                  onClick={() => editBand(target, index, { band_type: b.value })}
                >
                  {bandIcon(b.value)}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="encoder-bank flex-1" key={index}>
          <InputGainKnob
            detail={detail}
            control="frequency"
            reset={[100, 80, 400, 2000, 8000, 18000][index]}
            label="Frequency"
            editable={{
              value: band.frequency_hz,
              min,
              max,
              commit: (frequency_hz) => editBand(target, index, { frequency_hz }),
            }}
            value={100 * ratioAt(band.frequency_hz, min, max)}
            min={0}
            max={100}
            step={0.1}
            valueDisplay={() => Math.round(band.frequency_hz) + " Hz"}
            onChange={(v) =>
              editBand(target, index, { frequency_hz: frequencyAt(v / 100, min, max) })
            }
          />
          {gain && (
            <InputGainKnob
              detail={detail}
              control="eqGain"
              label="Gain"
              editable
              value={band.gain_db}
              min={EQ_MIN_GAIN}
              max={EQ_MAX_GAIN}
              step={0.1}
              valueDisplay={(v) => (v > 0 ? "+" : "") + v.toFixed(1) + " dB"}
              onChange={(gain_db) => editBand(target, index, { gain_db })}
            />
          )}
          {q && (
            <InputGainKnob
              detail={detail}
              control="q"
              label="Q"
              editable
              value={band.q}
              min={EQ_MIN_Q}
              max={EQ_MAX_Q}
              step={0.01}
              valueDisplay={(v) => v.toFixed(2)}
              onChange={(q) => editBand(target, index, { q })}
            />
          )}
        </div>
      </div>
    </div>
  );
}
