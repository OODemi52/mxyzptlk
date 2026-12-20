import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const {
  defaults,
  stages,
  captureProcessing,
  captureTone,
  selectStages,
  forContext,
  validData,
  parsePresets,
  scopeName,
  sameName,
  validName,
} = await loadModule(new URL("../src/features/presets/model.ts", import.meta.url));
const { differences } = await loadModule(
  new URL("../src/features/presets/diff.ts", import.meta.url),
);
const strip = (settings) => ({ kind: "strip", settings });
const context = (scope) => ({ kind: "strip", scope, target: { kind: "bus", index: 3 } });
const source = structuredClone(defaults);
const raw = {
  muted: true,
  solo: true,
  gain_db: -16,
  pan: -1,
  input_gain_db: 35,
  polarity_inverted: true,
  eq_bands: source.eq.map((b) => ({ ...b, extra: "ignored" })),
};
for (const [stage, key] of [
  ["gate", "expander"],
  ["dynamics", "compressor"],
]) {
  for (const [name, value] of Object.entries(source[stage])) raw[key + "_" + name] = value;
}

test("strip capture never carries fader, trim, pan, mute, solo or arbitrary fields", () => {
  const data = captureProcessing(raw);
  assert.deepEqual(data, defaults);
  data.eq[0].enabled = true;
  assert.equal(raw.eq_bands[0].enabled, false);
  assert.equal(defaults.eq[0].enabled, false);
  assert.equal(validData(strip(data)), true);
  for (const scope of stages) {
    const scoped = forContext(strip(data), context(scope));
    assert.deepEqual(Object.keys(scoped.settings), [scope]);
    assert.equal(validData(scoped), true);
  }
  assert.equal(forContext(strip({ eq: data.eq }), context("gate")), null);
  assert.equal(forContext(strip(data), { kind: "inputs" }), null);
  assert.equal(scopeName(strip(defaults)), "Gate · Dynamics · EQ");
  assert.equal(validData(strip(selectStages(defaults, []))), false);
});

test("return tone omits routing, level and enabled, and cannot cross effect slots", () => {
  const common = { bus_index: 8, enabled: true, return_gain_db: -11.4 };
  const engine = {
    reverb: { ...common, decay_seconds: 1.1, damping: 0.2 },
    delay: { ...common, time_ms: 375, feedback: 0.34, width: 0.9 },
    chorus: { ...common, rate_hz: 0.7, depth_ms: 1.4, width: 0.8 },
  };
  for (const kind of Object.keys(engine)) {
    const data = captureTone(engine, kind);
    assert.ok(validData(data));
    for (const key of Object.keys(common)) assert.equal(key in data.settings, false);
    for (const effect of Object.keys(engine))
      assert.deepEqual(forContext(data, { kind: "effect", effect }), kind === effect ? data : null);
    assert.equal(validData({ ...data, settings: { ...data.settings, enabled: true } }), false);
  }
  assert.equal(
    validData({
      ...captureTone(engine, "delay"),
      settings: { time_ms: 400, width: 0.8, feedback: 0.651 },
    }),
    false,
  );
});

test("out-of-range parameters and unwanted recall scope are rejected without rewriting storage", () => {
  const data = strip(defaults);
  const entry = { name: "Piano", savedAt: 129, data };
  assert.deepEqual(parsePresets(null), []);
  assert.deepEqual(parsePresets(JSON.stringify([entry])), [entry]);
  for (const next of [
    strip({ eq: defaults.eq.slice(0, 5) }),
    strip({ eq: [null, ...defaults.eq.slice(1)] }),
    strip({ eq: defaults.eq.map((b) => ({ ...b, q: 0 })) }),
    strip({ eq: defaults.eq.map((b) => ({ ...b, band_type: "unknown" })) }),
    strip({ gate: { ...defaults.gate, threshold_db: -81 } }),
    strip({ gate: { ...defaults.gate, enabled: 1 } }),
    strip({ dynamics: { ...defaults.dynamics, ratio: 21 } }),
    strip({ gate: { ...defaults.gate, hold_ms: Infinity } }),
    strip({ ...defaults, solo: true }),
    strip({ dynamics: { ...defaults.dynamics, device_id: "speaker" } }),
    { kind: "strip", settings: {}, mute: false },
    { kind: "inputs", sources: [] },
    { kind: "future" },
    null,
    {},
  ]) {
    assert.equal(validData(next), false);
    assert.throws(() => parsePresets(JSON.stringify([{ ...entry, data: next }])));
  }
  assert.throws(() => parsePresets('[{"name":'));
  assert.throws(() => parsePresets("true"));
  assert.ok(sameName("Écho", "e\u0301cho"));
  for (const bad of ["\r", null, "", "x\nY", "  ", " abc", "A".repeat(57)])
    assert.equal(validName(bad), false);
});

test("input patches can share a source and turn off destinations, but cannot assign devices", () => {
  const channel = { kind: "input_channel", channel_index: 1 };
  const data = { kind: "inputs", sources: [channel, channel, { kind: "off" }] };
  assert.ok(validData(data));
  assert.deepEqual(forContext(data, { kind: "inputs" }), data);
  assert.equal(forContext(data, context("all")), null);
  for (const s of [
    { ...channel, channel_index: 1.5 },
    { ...channel, channel_index: -1 },
    { ...channel, channel_index: 3 },
    { kind: "off", channel_index: 1 },
    { kind: "bus" },
  ]) {
    assert.equal(validData({ ...data, sources: [channel, channel, s] }), false);
  }
  assert.equal(validData({ ...data, selected_output_device_id: 4 }), false);
});

test("comparison lists exactly the altered fields with units, respecting audio float precision", () => {
  const changed = structuredClone(defaults);
  changed.eq[3].frequency_hz = 2455;
  changed.gate.enabled = true;
  changed.dynamics.attack_ms = 14;
  assert.deepEqual(differences(strip(defaults), strip(changed)), [
    { name: "Gate · Processing", before: "Bypassed", after: "On", stage: "gate" },
    { name: "Dynamics · Attack", before: "10 ms", after: "14 ms", stage: "dynamics" },
    { name: "High mid · Frequency", before: "2000 Hz", after: "2455 Hz", stage: "eq" },
  ]);
  const delay = (f) => ({
    kind: "effect",
    effect: "delay",
    settings: { time_ms: 200, width: 0.5, feedback: f },
  });
  assert.deepEqual(differences(delay(0.28), delay(Math.fround(0.28))), []);
  assert.equal(differences(delay(0.28), delay(0.42))[0].after, "42%");
});
