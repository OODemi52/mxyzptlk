import { InputGainKnob } from "@/components/ui/knob/knob";
import { useEffectSlot } from "../hooks/use-effect-slot";

const percent = (n: number) => Math.round(100 * n) + "%";
const milliseconds = (n: number) => Number(n.toFixed(2)) + " ms";

export function EffectControls() {
  const { settings: p, kind, update } = useEffectSlot();
  if (!p) return null;
  return (
    <div className="control-deck" key={kind}>
      <div className="encoder-bank">
        {"decay_seconds" in p ? (
          <>
            <InputGainKnob
              control="decay"
              label="Decay"
              min={0.2}
              max={8}
              step={0.1}
              value={p.decay_seconds}
              valueDisplay={(v) => v.toFixed(1) + " s"}
              onChange={(decay_seconds) => update({ decay_seconds })}
            />
            <InputGainKnob
              control="damping"
              label="Damping"
              min={0}
              max={1}
              step={0.01}
              value={p.damping}
              valueDisplay={percent}
              onChange={(damping) => update({ damping })}
            />
          </>
        ) : (
          <>
            {"time_ms" in p ? (
              <>
                <InputGainKnob
                  control="time"
                  label="Time"
                  min={50}
                  max={1000}
                  step={1}
                  value={p.time_ms}
                  valueDisplay={milliseconds}
                  onChange={(time_ms) => update({ time_ms })}
                />
                <InputGainKnob
                  control="feedback"
                  label="Feedback"
                  min={0}
                  max={0.65}
                  step={0.01}
                  value={p.feedback}
                  valueDisplay={percent}
                  onChange={(feedback) => update({ feedback })}
                />
              </>
            ) : (
              <>
                <InputGainKnob
                  control="rate"
                  label="Rate"
                  min={0.1}
                  max={3}
                  step={0.05}
                  value={p.rate_hz}
                  valueDisplay={(v) => v.toFixed(2) + " Hz"}
                  onChange={(rate_hz) => update({ rate_hz })}
                />
                <InputGainKnob
                  control="depth"
                  label="Depth"
                  min={0.5}
                  max={6}
                  step={0.1}
                  value={p.depth_ms}
                  valueDisplay={milliseconds}
                  onChange={(depth_ms) => update({ depth_ms })}
                />
              </>
            )}
            <InputGainKnob
              control={kind === "delay" ? "delayWidth" : "chorusWidth"}
              label="Width"
              min={0}
              max={1}
              step={0.01}
              value={p.width}
              valueDisplay={percent}
              onChange={(width) => update({ width })}
            />
          </>
        )}
        <InputGainKnob
          control={`${kind}Return`}
          label="Return"
          min={-60}
          max={6}
          step={0.5}
          value={p.return_gain_db}
          tone="green"
          onChange={(return_gain_db) => update({ return_gain_db })}
        />
      </div>
      <p>
        {kind === "reverb"
          ? "Damping softens high frequencies as the room decays."
          : kind === "delay"
            ? "Tap twice to set the repeat time. Width spreads echoes between left and right."
            : "Rate controls modulation speed. Depth sets the pitch movement."}
      </p>
    </div>
  );
}
