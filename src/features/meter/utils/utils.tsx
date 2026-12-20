import { MeterPalette, MeterZone } from "../types/meter";

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const minDb = -60;
export const maxDb = 0;
export const DEFAULT_LED_COUNT = 20;
export const defaultWarnDb = -18;
export const defaultClipDb = -3;

export const defaultPalette: MeterPalette = {
  ok: { fill: "#6ddc7e", glow: "rgba(109,220,126,0.5)" },
  warn: { fill: "#f0a930", glow: "rgba(240,169,48,0.5)" },
  clip: { fill: "#ef4444", glow: "rgba(239,68,68,0.6)" },
  muted: "#6b7280",
  unlit: "rgba(255,255,255,0.06)",
};

export const toDb = (value: number, min = minDb, max = maxDb) => {
  if (value <= 0) {
    return min;
  }
  const db = 20 * Math.log10(value);
  return Math.max(min, Math.min(max, db));
};

export const normalizeDb = (db: number, min = minDb, max = maxDb) =>
  clamp01((db - min) / (max - min));

export const indexToDb = (
  index: number,
  ledCount: number,
  min = minDb,
  max = maxDb,
) => {
  if (ledCount <= 1) {
    return max;
  }
  const ratio = clamp01(index / (ledCount - 1));
  return min + ratio * (max - min);
};

export const dbToIndex = (
  db: number,
  ledCount: number,
  min = minDb,
  max = maxDb,
) => {
  if (ledCount <= 1) {
    return 0;
  }
  const ratio = normalizeDb(db, min, max);
  return Math.round(ratio * (ledCount - 1));
};

export const dbToLitCount = (
  db: number,
  ledCount: number,
  min = minDb,
  max = maxDb,
) => Math.round(normalizeDb(db, min, max) * ledCount);

export const getZoneForDb = (
  db: number,
  warnDb = defaultWarnDb,
  clipDb = defaultClipDb,
): MeterZone => {
  if (db >= clipDb) {
    return "clip";
  }
  if (db >= warnDb) {
    return "warn";
  }
  return "ok";
};
