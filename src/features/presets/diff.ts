import type { PresetData, Stage } from "./model";

export type Change = { name: string; before: string; after: string; stage?: Stage };
const names: Record<string, string> = {
  enabled: "Processing",
  detector_mode: "Detector",
  threshold_db: "Threshold",
  ratio: "Ratio",
  attack_ms: "Attack",
  hold_ms: "Hold",
  release_ms: "Release",
  range_db: "Range",
  sidechain_hpf_hz: "Detector filter",
  makeup_db: "Makeup",
  knee_db: "Knee",
  band_type: "Shape",
  frequency_hz: "Frequency",
  gain_db: "Gain",
  q: "Q",
  decay_seconds: "Decay",
  damping: "Damping",
  time_ms: "Delay",
  width: "Width",
  feedback: "Feedback",
  rate_hz: "Rate",
  depth_ms: "Depth",
};
const bands = ["Low cut", "Low", "Low mid", "High mid", "High", "High cut"];

function format(key: string, value: unknown) {
  if (typeof value === "boolean") return value ? "On" : "Bypassed";
  if (typeof value === "string")
    return value === "Rms" ? "RMS" : value.replace(/([a-z])([A-Z])/g, "$1 $2");
  if (typeof value !== "number") return "—";
  if (["feedback", "width", "damping"].includes(key)) return Number((value * 100).toFixed(2)) + "%";
  const suffix = key.endsWith("_db")
    ? " dB"
    : key.endsWith("_hz")
      ? " Hz"
      : key.endsWith("_ms")
        ? " ms"
        : key.endsWith("_seconds")
          ? " s"
          : key === "ratio"
            ? ":1"
            : "";
  return Number(value.toFixed(3)) + suffix;
}

export function differences(before: PresetData, after: PresetData): Change[] {
  const rows: Change[] = [];
  function compare(
    a: Record<string, unknown>,
    b: Record<string, unknown>,
    stage?: Stage,
    prefix = "",
  ) {
    for (const [key, next] of Object.entries(b)) {
      const prior = a[key];
      if (
        prior === next ||
        (typeof prior === "number" &&
          typeof next === "number" &&
          Math.fround(prior) === Math.fround(next))
      )
        continue;
      rows.push({
        name: prefix + (names[key] ?? key),
        before: format(key, prior),
        after: format(key, next),
        stage,
      });
    }
  }
  if (before.kind === "effect" && after.kind === "effect" && before.effect === after.effect)
    compare(before.settings, after.settings);
  if (before.kind === "strip" && after.kind === "strip") {
    const a = before.settings,
      b = after.settings;
    if (a.gate && b.gate) compare(a.gate, b.gate, "gate", "Gate · ");
    if (a.dynamics && b.dynamics) compare(a.dynamics, b.dynamics, "dynamics", "Dynamics · ");
    const prior = a.eq;
    if (prior && b.eq) b.eq.forEach((band, i) => compare(prior[i], band, "eq", bands[i] + " · "));
  }
  return rows;
}
