import type { Effects, EffectKind, EffectSettings } from "../engine/types";

export const slots = ["reverb", "delay", "chorus"] as const;
export const names = { reverb: "Reverb", delay: "Delay", chorus: "Chorus" };
export type EffectPatch = Partial<Effects["reverb"] & Effects["delay"] & Effects["chorus"]>;

/** Reverb can stay audible on a direct bus in older mixes. New returns
 * always require an explicit bus setup before they can be enabled. */
export function returnState(kind: EffectKind, enabled: boolean, direct: boolean) {
  if (!enabled) return direct ? "setup" : "bypassed";
  return direct && kind !== "reverb" ? "blocked" : "on";
}

export function describeTone(settings: Effects[EffectKind]) {
  if ("time_ms" in settings)
    return {
      primary: Math.round(settings.time_ms) + " ms",
      secondary: Math.round(settings.feedback * 100) + "% feedback",
    };
  if ("rate_hz" in settings)
    return {
      primary: settings.rate_hz.toFixed(2) + " Hz",
      secondary: settings.depth_ms.toFixed(1) + " ms depth",
    };
  return {
    primary: settings.decay_seconds.toFixed(1) + " s",
    secondary: Math.round(settings.damping * 100) + "% damping",
  };
}

// A preset changes the sound only. Levels, routing and bypass belong to the operator.
type Preset<K extends EffectKind> = {
  label: string;
  values: Omit<Effects[K], "enabled" | "return_gain_db" | "bus_index">;
};
export const presets: { [K in EffectKind]: Preset<K>[] } = {
  reverb: [
    { label: "Small room", values: { decay_seconds: 0.7, damping: 0.64 } },
    { label: "Vocals", values: { decay_seconds: 1.8, damping: 0.5 } },
    { label: "Wide hall", values: { decay_seconds: 3.2, damping: 0.38 } },
  ],
  delay: [
    { label: "Slapback", values: { time_ms: 105, feedback: 0, width: 0 } },
    { label: "Echo", values: { time_ms: 375, feedback: 0.28, width: 0.75 } },
    { label: "Ping pong", values: { time_ms: 480, feedback: 0.42, width: 1 } },
  ],
  chorus: [
    { label: "Subtle", values: { rate_hz: 0.3, depth_ms: 1, width: 0.5 } },
    { label: "Wide keys", values: { rate_hz: 0.45, depth_ms: 2, width: 0.8 } },
    { label: "Shimmer", values: { rate_hz: 1.2, depth_ms: 2.8, width: 1 } },
  ],
};

export function matchesPreset(settings: Effects[EffectKind], values: EffectPatch) {
  return Object.entries(values).every(
    ([key, value]) =>
      Math.abs(Number((settings as EffectPatch)[key as keyof EffectPatch]) - Number(value)) <
      0.0001,
  );
}

export function tapInterval(previous: number | null, now: number) {
  if (previous === null) return null;
  const interval = Math.round(now - previous);
  return interval >= 50 && interval <= 1000 ? interval : null;
}

function bound(value: number, min: number, max: number, original: number) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : original;
}

export function patchTimeEffect(
  state: Effects,
  kind: "delay" | "chorus",
  patch: EffectPatch,
  count: number,
): EffectSettings {
  const prev = state[kind];
  const bus_index = Math.trunc(
    bound(patch.bus_index ?? prev.bus_index, 0, Math.max(0, count - 1), prev.bus_index),
  );
  const common = {
    bus_index,
    enabled: prev.bus_index === bus_index && (patch.enabled ?? prev.enabled),
    return_gain_db: bound(patch.return_gain_db ?? prev.return_gain_db, -60, 6, prev.return_gain_db),
    width: bound(patch.width ?? prev.width, 0, 1, prev.width),
  };
  if (kind === "delay") {
    const d = state.delay;
    return {
      kind,
      settings: {
        ...common,
        time_ms: bound(patch.time_ms ?? d.time_ms, 50, 1000, d.time_ms),
        feedback: bound(patch.feedback ?? d.feedback, 0, 0.65, d.feedback),
      },
    };
  }
  const c = state.chorus;
  return {
    kind,
    settings: {
      ...common,
      rate_hz: bound(patch.rate_hz ?? c.rate_hz, 0.1, 3, c.rate_hz),
      depth_ms: bound(patch.depth_ms ?? c.depth_ms, 0.5, 6, c.depth_ms),
    },
  };
}
