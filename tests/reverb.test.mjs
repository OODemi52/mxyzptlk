import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const { DEFAULT_REVERB, patchReverb } = await loadModule(new URL("../src/features/effects/reverb.ts", import.meta.url));

test("shared reverb starts bypassed with a conservative return", () => {
  assert.deepEqual(DEFAULT_REVERB, {
    enabled: false,
    bus_index: 15,
    decay_seconds: 1.8,
    damping: 0.5,
    return_gain_db: -12,
  });
});

test("successive reverb gestures retain the other knobs in a full-settings write", () => {
  const decay = patchReverb(DEFAULT_REVERB, { decay_seconds: 3.2 }, 16);
  const damping = patchReverb(decay, { damping: 0.8 }, 16);
  const gain = patchReverb(damping, { return_gain_db: -18 }, 16);
  assert.deepEqual(gain, {
    ...DEFAULT_REVERB,
    decay_seconds: 3.2,
    damping: 0.8,
    return_gain_db: -18,
  });
  assert.equal(DEFAULT_REVERB.decay_seconds, 1.8, "defaults are not mutated");
});

test("reverb ranges match the backend limits", () => {
  assert.deepEqual(patchReverb(DEFAULT_REVERB, {
    bus_index: 100, decay_seconds: 100, damping: 100, return_gain_db: 100,
  }, 16), {
    enabled: false, bus_index: 15, decay_seconds: 8, damping: 1, return_gain_db: 6,
  });
  assert.deepEqual(patchReverb(DEFAULT_REVERB, {
    bus_index: -1, decay_seconds: -1, damping: -1, return_gain_db: -100,
  }, 16), {
    enabled: false, bus_index: 0, decay_seconds: 0.2, damping: 0, return_gain_db: -60,
  });
});

test("invalid reverb values fall back safely without escaping bus bounds", () => {
  assert.deepEqual(patchReverb(DEFAULT_REVERB, {
    bus_index: NaN, decay_seconds: Infinity, damping: NaN, return_gain_db: -Infinity,
  }, 8), { ...DEFAULT_REVERB, bus_index: 7 });
  assert.equal(patchReverb(DEFAULT_REVERB, {}, 0).bus_index, 0);
  assert.equal(patchReverb(DEFAULT_REVERB, { bus_index: 3.7 }, 16).bus_index, 3);
});

test("a feed-bus change can bypass without resetting the room settings", () => {
  const current = { ...DEFAULT_REVERB, enabled: true, decay_seconds: 4 };
  assert.deepEqual(patchReverb(current, { bus_index: 4, enabled: false }, 16), {
    ...current, bus_index: 4, enabled: false,
  });
});
