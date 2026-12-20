import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const { frequencyAt, ratioAt, frequencyRange, gainY, hasGain, hasQ, curvePath, responseGrid } =
  await loadModule(new URL("../src/features/eq/response.ts", import.meta.url));
const center = frequencyAt(0.5);
const peak = { enabled: true, band_type: "Peak", frequency_hz: center, q: 1, gain_db: 8 };
function near(actual, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(actual - expected) < tolerance, actual + " should be near " + expected);
}

test("EQ handles and knobs share the same logarithmic frequency mapping", () => {
  for (const i of [0, 1, 2, 3, 4, 5]) {
    const [min, max] = frequencyRange(i);
    near(frequencyAt(0.5, min, max), Math.sqrt(min * max));
    for (const t of [0, 0.1, 0.5, 0.7, 1]) near(ratioAt(frequencyAt(t, min, max), min, max), t);
    near(ratioAt(0, min, max), 0);
    near(ratioAt(1e6, min, max), 1);
  }
  assert.deepEqual([35, 20, 0, -20, -120].map(gainY), [0, 0, 50, 100, 100]);
});
test("Combined response adds gains in dB and ignores bypassed bands", () => {
  const { combined, values } = responseGrid(48000);
  const cut = { ...peak, gain_db: -8 };
  near(values(peak)[160], 8);
  const bypassed = { ...peak, enabled: false };
  near(combined([peak, peak, bypassed])[160], 16);
  for (const value of combined([peak, cut, bypassed])) near(value, 0);
  assert.equal(values(peak), values(peak));
  assert.notEqual(values(cut), values(peak));
});
test("Shelves follow the Rust slope of 1, independent of Q", () => {
  const { values } = responseGrid(48000);
  for (const type of ["LowShelf", "HighShelf"]) {
    const band = { ...peak, band_type: type };
    const curve = values(band);
    near(curve[160], 4);
    assert.deepEqual(curve, values({ ...band, q: 9 }));
    assert.equal(hasQ(type), false);
    assert.equal(hasGain(type), true);
    // Evaluate the magnitude at half the corner frequency after bilinear prewarping.
    const ratio =
      Math.tan((Math.PI * frequencyAt(0.4)) / 48000) / Math.tan((Math.PI * center) / 48000);
    const x = (type === "LowShelf" ? ratio : 1 / ratio) ** 4;
    const a2 = 10 ** (peak.gain_db / 20);
    near(curve[128], 10 * Math.log10((a2 * (a2 + x)) / (1 + a2 * x)));
  }
});
test("Cut, pass and notch filters ignore gain and remain finite at the center", () => {
  const { values } = responseGrid(44100);
  for (const type of ["BandPass", "Notch", "HighPass", "LowPass"]) {
    const band = { ...peak, band_type: type, q: Math.SQRT1_2 };
    const curve = values(band);
    assert.equal(hasGain(type), false);
    assert.equal(hasQ(type), true);
    assert.deepEqual(curve, values({ ...band, gain_db: 0 }));
    near(curve[160], type === "Notch" ? -120 : 10 * Math.log10(0.5));
    assert.doesNotMatch(curvePath(curve), /NaN|Infinity/);
  }
});
test("The DSP clamps corners to 45 percent of the current sample rate", () => {
  for (const rate of [44100, 48000]) {
    const { values } = responseGrid(rate);
    assert.deepEqual(
      values({ ...peak, frequency_hz: 22000 }),
      values({ ...peak, frequency_hz: 0.45 * rate }),
    );
  }
});
