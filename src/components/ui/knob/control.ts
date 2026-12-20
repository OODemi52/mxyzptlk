// Numeric entries use display units. Conversion to normalized pan, percentages,
// frequencies and linear send gain belongs at each control's commit boundary.
export type NumericInput = {
  value: number;
  min: number;
  max: number;
  commit: (value: number) => void;
};

const parameter = (name: string, unit: string, reset: number | null, gain = false) => ({
  name,
  unit,
  reset,
  gain,
});
export const controls = {
  trim: parameter("Input trim", "dB", 0, true),
  fader: parameter("Fader level", "dB", 0, true),
  monitor: parameter("Monitor level", "dB", 0, true),
  send: parameter("Send level", "dB", -60, true),
  pan: parameter("Pan", "", 0),
  ceiling: parameter("Limiter ceiling", "dB", -1, true),
  gateThreshold: parameter("Gate threshold", "dB", -45),
  gateRatio: parameter("Gate ratio", ":1", 2),
  gateAttack: parameter("Gate attack", "ms", 5),
  gateHold: parameter("Gate hold", "ms", 40),
  gateRelease: parameter("Gate release", "ms", 160),
  gateRange: parameter("Gate range", "dB", 40),
  gateDetector: parameter("Gate detector filter", "Hz", 80),
  compThreshold: parameter("Compressor threshold", "dB", -18),
  compRatio: parameter("Compression ratio", ":1", 4),
  compAttack: parameter("Compressor attack", "ms", 10),
  compRelease: parameter("Compressor release", "ms", 120),
  makeup: parameter("Makeup gain", "dB", 0, true),
  knee: parameter("Compressor knee", "dB", 0),
  compDetector: parameter("Compressor detector filter", "Hz", 80),
  frequency: parameter("Band frequency", "Hz", null),
  eqGain: parameter("Band gain", "dB", 0, true),
  q: parameter("Band Q", "", 1),
  lowCut: parameter("Low cut", "Hz", 100),
  highCut: parameter("High cut", "Hz", 18000),
  decay: parameter("Reverb decay", "s", 1.8),
  damping: parameter("Reverb damping", "%", 50),
  time: parameter("Delay time", "ms", 375),
  feedback: parameter("Delay feedback", "%", 28),
  rate: parameter("Chorus rate", "Hz", 0.45),
  depth: parameter("Chorus depth", "ms", 2),
  delayWidth: parameter("Delay width", "%", 75),
  chorusWidth: parameter("Chorus width", "%", 80),
  reverbReturn: parameter("Reverb return", "dB", -12, true),
  delayReturn: parameter("Delay return", "dB", -18, true),
  chorusReturn: parameter("Chorus return", "dB", -18, true),
};
export type ControlId = keyof typeof controls;

export function parseControl(
  text: string,
  id: ControlId,
  bounds: Pick<NumericInput, "min" | "max">,
) {
  let raw = text.trim().replace(/−/g, "-").toLowerCase();
  let factor = 1;
  const unit = controls[id].unit.toLowerCase();
  if (id === "pan") {
    if (/^(c|center)$/.test(raw)) raw = "0";
    const side = /^(?:(l|r)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(l|r))$/.exec(raw);
    if (side) {
      factor = (side[1] ?? side[4]) === "l" ? -1 : 1;
      raw = side[2] ?? side[3];
    }
  } else if (unit === "hz" && /k(?:hz)?$/.test(raw)) {
    raw = raw.replace(/k(?:hz)?$/, "").trim();
    factor = 1000;
  } else if (unit && raw.endsWith(unit)) {
    raw = raw.slice(0, -unit.length).trim();
  }
  if (id === "send" && /^(?:-inf|-∞|off)$/.test(raw)) return bounds.min;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)) return null;
  const value = Number(raw) * factor;
  return Number.isFinite(value) && value >= bounds.min && value <= bounds.max ? value : null;
}

export function formatControl(value: number, id: ControlId) {
  const n = Number(value.toFixed(3));
  if (id === "pan") return !n ? "Center" : Math.abs(n) + (n < 0 ? "L" : "R");
  if (id === "send" && n <= -60) return "−∞ dB";
  const unit = controls[id].unit;
  return n + (unit === ":1" || unit === "%" || !unit ? unit : " " + unit);
}

export function riskyChange(id: ControlId, from: number, to: number) {
  return (id === "ceiling" && to >= -0.05 && from < -0.05) || (controls[id].gain && to - from > 6);
}

export function controlRange(id: ControlId, entry: Pick<NumericInput, "min" | "max">) {
  if (id === "pan") return "−100 to 100 · L, C or R";
  const unit = controls[id].unit;
  return (
    [entry.min, "to", Number(entry.max.toFixed(2)), unit].join(" ").trim() +
    (id === "send" ? " · −60 is silent" : id === "ceiling" ? " · 0 leaves no headroom" : "")
  );
}
