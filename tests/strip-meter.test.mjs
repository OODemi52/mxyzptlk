import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const { stripLights, stripSegments } = await loadModule(
  new URL("../src/features/fader-bank/utils/meter.ts", import.meta.url),
);

function snapshot(peakDb, rmsDb = -Infinity, gate = 0, comp = 0) {
  return {
    levels: {
      channels: [{ peak: 10 ** (peakDb / 20), rms: 10 ** (rmsDb / 20) }],
      buses: [{ peak: 0, rms: 0 }],
    },
    expander: { channels: [gate], buses: [0] },
    compressor: { channels: [comp], buses: [0] },
  };
}

const channels = (...args) => stripLights(snapshot(...args), "channels", 0);

test("strip lamps switch at the printed scale even within one dB", () => {
  assert.deepEqual(
    stripSegments.map((s) => s.label),
    ["Gate", "-60", "-30", "-18", "-12", "-6", "COMP", "CLIP"],
  );
  for (const [db, row] of [
    [-60, 1],
    [-30, 2],
    [-18, 3],
    [-12, 4],
    [-6, 5],
    [-3, 7],
  ]) {
    const bit = 1 << row;
    assert.equal(channels(db - 0.01) & bit, 0);
    assert.equal(channels(db) & bit, 0);
    assert.equal(channels(db + 0.01) & bit, bit);
  }
});

test("levels in the same band share a single render state, independent of RMS changes", () => {
  assert.equal(channels(-16, -24), channels(-14, -20));
  assert.equal(channels(-16, -10), channels(-10, -16));
  assert.equal(channels(-Infinity), 0);
  assert.equal(channels(0), 0b10111110);
  assert.equal(channels(6), channels(0));
});

test("channel and bus gain reduction light independently even in silence", () => {
  const signal = snapshot(-Infinity, -Infinity, -0.1);
  signal.compressor.buses[0] = -0.01;
  assert.equal(stripLights(signal, "channels", 0), 1);
  assert.equal(stripLights(signal, "buses", 0), 1 << 6);
  assert.equal(stripLights(signal, "buses", 3), 0);
  assert.equal(stripLights(null, "channels", 0), 0);
  assert.equal(channels(0, 0, -10, -12), 255);
});
