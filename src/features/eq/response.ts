import type { EqBandSnapshot, EqBandType } from "@/features/engine/types";
export const EQ_MIN_FREQ = 20;
export const EQ_MAX_FREQ = 22_000;
export const EQ_MIN_GAIN = -20;
export const EQ_MAX_GAIN = 20;
export const EQ_MIN_Q = 0.3;
export const EQ_MAX_Q = 10;
// Matches the seven biquads in audio-engine/src/dsp/eq.rs.
function computeCoefficients(
  bandType: EqBandType,
  frequencyHz: number,
  gainDb: number,
  q: number,
  sampleRate: number,
) {
  const safeSampleRate = sampleRate > 0 ? sampleRate : 48_000;
  const clampedFreq = Math.min(
    Math.max(frequencyHz, EQ_MIN_FREQ),
    Math.min(EQ_MAX_FREQ, safeSampleRate * 0.45),
  );
  const omega = (2 * Math.PI * clampedFreq) / safeSampleRate;
  const sin = Math.sin(omega);
  const cos = Math.cos(omega);
  const clampedQ = Math.max(q, 0.0001);
  const alpha = sin / (2 * clampedQ);
  const gainForType = bandType === "LowPass" || bandType === "HighPass" ? 0 : gainDb;
  const a = Math.pow(10, gainForType / 40);

  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;

  switch (bandType) {
    case "Peak": {
      b0 = 1 + alpha * a;
      b1 = -2 * cos;
      b2 = 1 - alpha * a;
      a0 = 1 + alpha / a;
      a1 = -2 * cos;
      a2 = 1 - alpha / a;
      break;
    }
    case "LowShelf": {
      const sqrtA = Math.sqrt(a);
      const shelfAlpha = sin * Math.SQRT1_2;
      b0 = a * (a + 1 - (a - 1) * cos + 2 * sqrtA * shelfAlpha);
      b1 = 2 * a * (a - 1 - (a + 1) * cos);
      b2 = a * (a + 1 - (a - 1) * cos - 2 * sqrtA * shelfAlpha);
      a0 = a + 1 + (a - 1) * cos + 2 * sqrtA * shelfAlpha;
      a1 = -2 * (a - 1 + (a + 1) * cos);
      a2 = a + 1 + (a - 1) * cos - 2 * sqrtA * shelfAlpha;
      break;
    }
    case "HighShelf": {
      const sqrtA = Math.sqrt(a);
      const shelfAlpha = sin * Math.SQRT1_2;
      b0 = a * (a + 1 + (a - 1) * cos + 2 * sqrtA * shelfAlpha);
      b1 = -2 * a * (a - 1 + (a + 1) * cos);
      b2 = a * (a + 1 + (a - 1) * cos - 2 * sqrtA * shelfAlpha);
      a0 = a + 1 - (a - 1) * cos + 2 * sqrtA * shelfAlpha;
      a1 = 2 * (a - 1 - (a + 1) * cos);
      a2 = a + 1 - (a - 1) * cos - 2 * sqrtA * shelfAlpha;
      break;
    }
    case "Notch": {
      b0 = 1;
      b1 = -2 * cos;
      b2 = 1;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    }
    case "BandPass": {
      b0 = sin / 2;
      b1 = 0;
      b2 = -sin / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    }
    case "LowPass": {
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = (1 - cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    }
    case "HighPass": {
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    }
  }

  const invA0 = 1 / a0;
  return {
    b0: b0 * invA0,
    b1: b1 * invA0,
    b2: b2 * invA0,
    a1: a1 * invA0,
    a2: a2 * invA0,
  };
}

export function hasGain(type: EqBandType) {
  return type === "Peak" || type === "LowShelf" || type === "HighShelf";
}
export function hasQ(type: EqBandType) {
  return type !== "LowShelf" && type !== "HighShelf";
}
export function frequencyRange(index: number) {
  return index === 0
    ? [EQ_MIN_FREQ, 400]
    : index === 5
      ? [1000, EQ_MAX_FREQ]
      : [EQ_MIN_FREQ, EQ_MAX_FREQ];
}
export function ratioAt(hz: number, low = EQ_MIN_FREQ, high = EQ_MAX_FREQ) {
  return Math.log(Math.min(high, Math.max(low, hz)) / low) / Math.log(high / low);
}
export function frequencyAt(ratio: number, low = EQ_MIN_FREQ, high = EQ_MAX_FREQ) {
  return low * (high / low) ** Math.min(1, Math.max(0, ratio));
}
export function gainY(db: number) {
  return (
    (100 * (EQ_MAX_GAIN - Math.max(EQ_MIN_GAIN, Math.min(EQ_MAX_GAIN, db)))) /
    (EQ_MAX_GAIN - EQ_MIN_GAIN)
  );
}
export function formatHz(hz: number) {
  return hz >= 1000 ? Number((hz / 1000).toFixed(2)) + " kHz" : Math.round(hz) + " Hz";
}

// Cache the angular terms across all six filters for each point on the log axis.
function point(hz: number, rate: number) {
  const omega = (2 * Math.PI * hz) / rate;
  const cos = Math.cos(omega),
    sin = Math.sin(omega);
  return { cos, sin, cos2: 2 * cos * cos - 1, sin2: 2 * sin * cos };
}
function responseDb(
  c: ReturnType<typeof computeCoefficients>,
  { cos, sin, cos2, sin2 }: ReturnType<typeof point>,
) {
  const real = c.b0 + c.b1 * cos + c.b2 * cos2,
    imag = c.b1 * sin + c.b2 * sin2;
  const den = 1 + c.a1 * cos + c.a2 * cos2,
    phase = c.a1 * sin + c.a2 * sin2;
  return (
    10 * Math.log10(Math.max(1e-12, (real * real + imag * imag) / (den * den + phase * phase)))
  );
}

export function responseGrid(rate: number) {
  const sampleRate = rate > 0 ? rate : 48000;
  const points = Array.from({ length: 321 }, (_, i) => point(frequencyAt(i / 320), sampleRate));
  // The store replaces only edited bands. A drag can reuse the other curves.
  const cache = new WeakMap<EqBandSnapshot, number[]>();
  function values(band: EqBandSnapshot) {
    const cached = cache.get(band);
    if (cached) return cached;
    const c = computeCoefficients(
      band.band_type,
      band.frequency_hz,
      band.gain_db,
      band.q,
      sampleRate,
    );
    const data = points.map((p) => responseDb(c, p));
    cache.set(band, data);
    return data;
  }
  function combined(bands: EqBandSnapshot[]) {
    const total = new Float64Array(points.length);
    for (const band of bands)
      if (band.enabled)
        values(band).forEach((db, i) => {
          total[i] += db;
        });
    return total;
  }
  return { values, combined };
}

export function curvePath(values: ArrayLike<number>) {
  let path = "";
  for (let i = 0; i < values.length; i++) {
    path += (i ? "L" : "M") + i + " " + gainY(values[i]).toFixed(2);
  }
  return path;
}
