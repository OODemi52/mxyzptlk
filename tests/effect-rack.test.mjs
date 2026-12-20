import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const { describeTone, matchesPreset, patchTimeEffect, presets, returnState, tapInterval } =
  await loadModule(new URL("../src/features/effects/rack.ts", import.meta.url));

const mix = {
  delay: {
    bus_index: 14,
    enabled: true,
    time_ms: 422,
    feedback: 0.15,
    width: 0.8,
    return_gain_db: -30,
  },
  chorus: {
    bus_index: 13,
    enabled: true,
    rate_hz: 0.2,
    depth_ms: 1.2,
    width: 0.9,
    return_gain_db: -21,
  },
};

test("FX rack state separates bypass, setup and a blocked direct bus", () => {
  for (const kind of ["reverb", "delay", "chorus"]) {
    assert.equal(returnState(kind, false, false), "bypassed");
    assert.equal(returnState(kind, false, true), "setup");
    assert.equal(returnState(kind, true, false), "on");
    // A legacy reverb remains audible until explicitly bypassed.
    assert.equal(returnState(kind, true, true), kind === "reverb" ? "on" : "blocked");
  }
});

test("rack readouts describe the real decay, echo and modulation controls", () => {
  assert.deepEqual(describeTone({ decay_seconds: 1.8, damping: 0.55 }), {
    primary: "1.8 s",
    secondary: "55% damping",
  });
  assert.deepEqual(describeTone(mix.delay), { primary: "422 ms", secondary: "15% feedback" });
  assert.deepEqual(describeTone(mix.chorus), { primary: "0.20 Hz", secondary: "1.2 ms depth" });
});

test("preset recall leaves routing, gain and enablement with the operator", () => {
  for (const [slot, programs] of Object.entries(presets)) {
    for (const { values } of programs) {
      for (const key of ["bus_index", "return_gain_db", "enabled"]) assert(!(key in values));
      if (slot === "reverb") continue;
      const { settings, kind } = patchTimeEffect(mix, slot, values, 16);
      assert.equal(kind, slot);
      assert.deepEqual(settings, { ...mix[slot], ...values });
      assert(matchesPreset(settings, values));
    }
  }
});

test("moving a return to another bus bypasses it and does not affect other slots", () => {
  const before = structuredClone(mix);
  const moved = patchTimeEffect(mix, "delay", { bus_index: 22, enabled: true }, 16);
  assert.deepEqual(moved.settings, { ...mix.delay, enabled: false, bus_index: 15 });
  assert.deepEqual(mix, before);
});

test("time, feedback, width and depth remain within DSP bounds", () => {
  const { settings } = patchTimeEffect(mix, "delay", { time_ms: 3000, feedback: 1, width: -2 }, 16);
  assert.equal(settings.feedback, 0.65);
  assert.equal(settings.time_ms, 1000);
  assert.equal(settings.width, 0);
  const chorus = patchTimeEffect(mix, "chorus", { depth_ms: -1, rate_hz: NaN }, 16);
  assert.equal(chorus.settings.depth_ms, 0.5);
  assert.equal(chorus.settings.rate_hz, mix.chorus.rate_hz);
});

test("tap tempo requires two taps within the delay range", () => {
  assert.equal(tapInterval(null, 400), null);
  assert.equal(tapInterval(400, 419), null);
  assert.equal(tapInterval(400, 900.2), 500);
  assert.equal(tapInterval(400, 1400), 1000);
  assert.equal(tapInterval(400, 1650), null);
});
