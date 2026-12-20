import { clamp01, toDb } from "../../meter/utils/utils";

export type MeterState = {
  peak: number;
  rms: number;
};

export type ActiveMeterState = MeterState & {
  active: boolean;
};

const QUANTIZE_DB_STEP = 1;

const quantizeDb = (db: number) =>
  Math.round(db / QUANTIZE_DB_STEP) * QUANTIZE_DB_STEP;

const quantizeReading = (reading: MeterState | null | undefined) => ({
  peak: quantizeDb(toDb(clamp01(reading?.peak ?? 0))),
  rms: quantizeDb(toDb(clamp01(reading?.rms ?? 0))),
});

export const areMeterStatesEqual = (
  a: MeterState | null | undefined,
  b: MeterState | null | undefined,
) => (a?.peak ?? 0) === (b?.peak ?? 0) && (a?.rms ?? 0) === (b?.rms ?? 0);

export const areMeterStatesQuantizedEqual = (
  a: MeterState | null | undefined,
  b: MeterState | null | undefined,
) => {
  const qa = quantizeReading(a);
  const qb = quantizeReading(b);
  return qa.peak === qb.peak && qa.rms === qb.rms;
};

export const areActiveMeterStatesEqual = (
  a: ActiveMeterState | null | undefined,
  b: ActiveMeterState | null | undefined,
) =>
  (a?.active ?? false) === (b?.active ?? false) &&
  areMeterStatesEqual(a, b);

export const areActiveMeterStatesQuantizedEqual = (
  a: ActiveMeterState | null | undefined,
  b: ActiveMeterState | null | undefined,
) => {
  const activeA = a?.active ?? false;
  const activeB = b?.active ?? false;
  if (activeA !== activeB) {
    return false;
  }
  if (!activeA && !activeB) {
    return true;
  }
  return areMeterStatesQuantizedEqual(a, b);
};
