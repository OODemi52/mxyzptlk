import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";
const { monitorChoiceError, outputLayout } = await loadModule(
  new URL("../src/features/audio-devices/audio-state.ts", import.meta.url),
);
const state = {
  selected_output_device_id: "program",
  output_error: null,
  output_status: "running",
  selected_monitor_device_id: "old",
};
const devices = [
  { id: "program", is_default: false },
  { id: "phones", is_default: true },
];
const error = (id, changes = {}, list = devices, useDefault = true) =>
  monitorChoiceError(id, "program", "old", { ...state, ...changes }, list, useDefault);

test("manual monitor selection stays independent from the program device", () => {
  assert.equal(error("phones"), null);
  assert.match(error("program"), /separate/);
  assert.match(error("phones", { output_status: "stopped" }), /Start Program/);
  assert.match(error("phones", { output_error: "error" }), /Start Program/);
});

test("device changes after opening the menu cannot silently redirect a solo", () => {
  assert.match(error("phones", { selected_output_device_id: "other" }), /selection changed/);
  assert.match(error("phones", { selected_monitor_device_id: "other" }), /selection changed/);
  assert.match(error("phones", {}, []), /disconnected/);
  const switched = [
    { id: "phones", is_default: false },
    { id: "speakers", is_default: true },
  ];
  assert.match(error("phones", {}, switched), /system output changed/);
  assert.equal(error("phones", {}, switched, false), null);
});

test("only the negotiated output width can declare stereo, mono or a larger interface", () => {
  assert.equal(outputLayout(null), "");
  assert.equal(outputLayout(0), "");
  assert.equal(outputLayout(1), "Mono sum");
  assert.equal(outputLayout(2), "Stereo");
  assert.equal(outputLayout(32), "L/R · 1–2");
});
