import assert from "node:assert/strict";
import test from "node:test";

import { loadModule } from "./helpers/load-module.mjs";

const {
  getOutputMeter,
  getProcessingMeter,
  getProcessingReduction,
  getProcessingStrip,
  getProcessingTarget,
} = await loadModule(new URL("../src/features/console/home/processing-target.ts", import.meta.url));
const { getSupportedHomeTab, isHomeTabSupported } = await loadModule(
  new URL("../src/features/console/home/navigation.ts", import.meta.url),
);

const channel = { kind: "channel", index: 0 };
const bus = { kind: "bus", index: 0 };
const state = {
  channels: [{ gain_db: -6, muted: false }],
  buses: [{ gain_db: -12, muted: true }],
};
const signal = {
  levels: {
    channels: [{ peak: 0.6, rms: 0.4 }],
    post_fader_channels: [{ peak: 0.3, rms: 0.2 }],
    buses: [{ peak: 0.15, rms: 0.1 }],
  },
  expander: { channels: [2], buses: [8] },
  compressor: { channels: [3], buses: [9] },
};

test("processing selection never treats master or invalid indices as a channel", () => {
  assert.equal(getProcessingTarget(channel), channel);
  assert.equal(getProcessingTarget(bus), bus);
  assert.equal(getProcessingTarget({ kind: "master" }), null);
  for (const index of [-1, NaN, Infinity, 1.5]) {
    assert.equal(getProcessingTarget({ kind: "channel", index }), null);
  }
  assert.equal(getProcessingStrip(state, channel), state.channels[0]);
  assert.equal(getProcessingStrip(state, bus), state.buses[0]);
  assert.equal(getProcessingStrip(state, null), null);
  assert.equal(getProcessingStrip(state, { kind: "bus", index: 9 }), null);
});

test("bus dynamics use bus reduction, even without an active hardware input", () => {
  assert.equal(getProcessingReduction(signal, channel, "expander", true), 2);
  assert.equal(getProcessingReduction(signal, channel, "compressor", true), 3);
  assert.equal(getProcessingReduction(signal, bus, "expander", false), 8);
  assert.equal(getProcessingReduction(signal, bus, "compressor", false), 9);
  assert.equal(getProcessingReduction(signal, channel, "compressor", false), 0);
  assert.equal(getProcessingReduction(null, bus, "compressor", false), 0);
  assert.equal(getProcessingReduction(signal, null, "compressor", true), 0);
});

test("processing meters identify real pre-fader channel and post-fader bus taps", () => {
  const channelMeter = getProcessingMeter(state, signal, channel, true);
  assert.equal(channelMeter.label, "Pre Fdr");
  assert.equal(channelMeter.peak, 0.6);
  assert.equal(channelMeter.active, true);
  const busMeter = getProcessingMeter(state, signal, bus, false);
  assert.equal(busMeter.label, "Out");
  assert.equal(busMeter.peak, 0.15);
  assert.equal(busMeter.muted, true);
  assert.equal(busMeter.active, true);
  assert.equal(getProcessingMeter(state, signal, channel, false).peak, 0);
  assert.equal(getProcessingMeter(null, signal, bus, true).active, false);
});

test("output controls and meters select the matching strip, not a channel stand-in", () => {
  assert.deepEqual(getOutputMeter(state, signal, channel, true), {
    active: true, muted: false, gainDb: -6, peak: 0.3, rms: 0.2,
  });
  assert.deepEqual(getOutputMeter(state, signal, bus, false), {
    active: true, muted: true, gainDb: -12, peak: 0.15, rms: 0.1,
  });
  assert.deepEqual(getOutputMeter(state, signal, null, true), {
    active: false, muted: false, gainDb: 0, peak: 0, rms: 0,
  });
});

test("master exposes its output controls without pretending channel DSP exists", () => {
  const tabs = ["home", "config", "gate", "dynamics", "eq", "sends", "main"];
  for (const tab of tabs) {
    assert.equal(isHomeTabSupported(tab, "channel"), true);
    assert.equal(isHomeTabSupported(tab, "master"), tab === "home" || tab === "main");
    assert.equal(getSupportedHomeTab(tab, "master"), tab === "home" ? "home" : "main");
  }
  assert.equal(getSupportedHomeTab("config", "bus"), "home");
  for (const tab of ["home", "gate", "dynamics", "eq", "sends", "main"]) {
    assert.equal(getSupportedHomeTab(tab, "bus"), tab);
  }
});
