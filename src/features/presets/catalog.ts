import { presets } from "@/features/effects/rack";
import { defaults, type Preset } from "./model";

const speech = defaults.eq.map((band, i) =>
  i === 0
    ? { ...band, enabled: true, frequency_hz: 85 }
    : i === 2
      ? { ...band, enabled: true, frequency_hz: 320, gain_db: -1.5, q: 1.1 }
      : { ...band },
);

// Modest starting points. No makeup boost or automatic gain compensation.
export const startingPoints: Preset[] = [
  { name: "Speech clarity", data: { kind: "strip", settings: { eq: speech } } },
  {
    name: "Gentle vocal leveling",
    data: {
      kind: "strip",
      settings: {
        dynamics: {
          ...defaults.dynamics,
          enabled: true,
          detector_mode: "Rms",
          threshold_db: -18,
          ratio: 2.5,
          attack_ms: 18,
          release_ms: 150,
          knee_db: 6,
        },
      },
    },
  },
  {
    name: "Soft expansion",
    data: {
      kind: "strip",
      settings: {
        gate: {
          ...defaults.gate,
          enabled: true,
          ratio: 1.6,
          threshold_db: -48,
          range_db: 10,
          hold_ms: 110,
          release_ms: 260,
        },
      },
    },
  },
  { name: "Flat strip", data: { kind: "strip", settings: defaults } },
  ...presets.reverb.map((p) => ({
    name: p.label,
    data: { kind: "effect" as const, effect: "reverb" as const, settings: p.values },
  })),
  ...presets.delay.map((p) => ({
    name: p.label,
    data: { kind: "effect" as const, effect: "delay" as const, settings: p.values },
  })),
  ...presets.chorus.map((p) => ({
    name: p.label,
    data: { kind: "effect" as const, effect: "chorus" as const, settings: p.values },
  })),
];

export function oneToOne(count: number): Preset {
  return {
    name: "One to one",
    data: {
      kind: "inputs",
      sources: Array.from({ length: count }, (_, channel_index) => ({
        kind: "input_channel",
        channel_index,
      })),
    },
  };
}
