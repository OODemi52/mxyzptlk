import type { ReverbSnapshot } from "../engine/types";

export const DEFAULT_REVERB: ReverbSnapshot = {
  enabled: false,
  bus_index: 15,
  decay_seconds: 1.8,
  damping: 0.5,
  return_gain_db: -12,
};

function clamp(value: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

export function patchReverb(
  current: ReverbSnapshot,
  patch: Partial<ReverbSnapshot>,
  busCount: number,
): ReverbSnapshot {
  const next = { ...current, ...patch };
  const lastBus = Math.max(0, Number.isFinite(busCount) ? Math.trunc(busCount) - 1 : 0);
  return {
    enabled: next.enabled,
    bus_index: Math.trunc(clamp(next.bus_index, 0, lastBus, Math.min(DEFAULT_REVERB.bus_index, lastBus))),
    decay_seconds: clamp(next.decay_seconds, 0.2, 8, DEFAULT_REVERB.decay_seconds),
    damping: clamp(next.damping, 0, 1, DEFAULT_REVERB.damping),
    return_gain_db: clamp(next.return_gain_db, -60, 6, DEFAULT_REVERB.return_gain_db),
  };
}
