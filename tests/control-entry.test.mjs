import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";
const { parseControl, riskyChange, formatControl } = await loadModule(
  new URL("../src/components/ui/knob/control.ts", import.meta.url),
);

test("decimal edits validate range, units, one sign and finite input", () => {
  const number = (s) => parseControl(s, "fader", { min: -60, max: 12 });
  for (const [text, value] of [
    [" −12.5 dB ", -12.5],
    ["+.5", 0.5],
    ["0", 0],
    ["12", 12],
  ])
    assert.equal(number(text), value);
  for (const text of [
    "",
    " ",
    ".",
    "0x10",
    "1e1",
    "Infinity",
    "1.2.3",
    "NaN",
    "12.1",
    "-60.1",
    "3 ms",
    "-∞",
    "--10",
  ])
    assert.equal(number(text), null);
});

test("typed knobs speak the same units as their labels", () => {
  for (const [text, id, value] of [
    ["C", "pan", 0],
    ["35L", "pan", -35],
    ["R 30", "pan", 30],
    ["−59", "pan", -59],
    ["3:1", "compRatio", 3],
    ["28%", "feedback", 28],
    ["120 ms", "gateHold", 120],
    ["−∞ dB", "send", -60],
  ]) {
    assert.equal(parseControl(text, id, { min: id === "send" ? -60 : -100, max: 150 }), value);
  }
  assert.equal(parseControl("2.4 kHz", "frequency", { min: 20, max: 16000 }), 2400);
  assert.equal(parseControl("24k", "frequency", { min: 20, max: 16000 }), null);
  assert.equal(parseControl("101R", "pan", { min: -100, max: 100 }), null);
  assert.equal(formatControl(-60, "send"), "−∞ dB");
  assert.equal(formatControl(-60, "fader"), "-60 dB");
});

test("large gain increases and moving the limiter to full scale require review", () => {
  for (const id of ["fader", "monitor", "trim", "makeup", "send", "delayReturn", "eqGain"]) {
    assert.equal(riskyChange(id, -30, 0), true);
    assert.equal(riskyChange(id, 0, -30), false);
    assert.equal(riskyChange(id, 0, 1), false);
  }
  assert.equal(riskyChange("ceiling", -1, 0), true);
  assert.equal(riskyChange("ceiling", -1, -0.1), false);
  assert.equal(formatControl(0, "ceiling"), "0 dB");
  assert.equal(riskyChange("pan", -100, 100), false);
});
