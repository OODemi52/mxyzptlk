import type { SignalSnapshot } from "../../meter/types/meter";

export type StripGroup = "channels" | "buses";

// Physical order from the bottom up. Compare against the linear thresholds
// directly so a small change across a lamp boundary is never rounded away.
function level(db: number, tone: "ok" | "warn" | "clip", label = String(db)) {
  return { kind: "level", label, tone, threshold: 10 ** (db / 20) } as const;
}

export const stripSegments = [
  { kind: "gate", label: "Gate", tone: "clip" },
  level(-60, "ok"),
  level(-30, "ok"),
  level(-18, "ok"),
  level(-12, "warn"),
  level(-6, "warn"),
  { kind: "compressor", label: "COMP", tone: "compressor" },
  level(-3, "clip", "CLIP"),
] as const;

// One bit per lamp gives Zustand a primitive to compare. The precise RMS
// readout samples the signal independently while its tooltip is open.
export function stripLights(signal: SignalSnapshot | null, group: StripGroup, index: number) {
  if (!signal) return 0;
  const reading = signal.levels[group][index];
  const volume = reading ? Math.max(reading.peak, reading.rms) : 0;
  let lights = 0;
  for (let i = 0; i < stripSegments.length; i++) {
    const segment = stripSegments[i];
    const lit =
      segment.kind === "gate"
        ? signal.expander[group][index] < 0
        : segment.kind === "compressor"
          ? signal.compressor[group][index] < 0
          : volume > segment.threshold;
    if (lit) lights |= 1 << i;
  }
  return lights;
}
