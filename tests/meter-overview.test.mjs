import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const { meterColumn, getMeterTarget, clearMeterPeaks, CLEAR_METER_PEAKS } = await loadModule(
  new URL("../src/features/meter/inspection.ts", import.meta.url),
);
const { meterView, analyzerTarget } = await loadModule(
  new URL("../src/features/console/meters/targets.ts", import.meta.url),
);
const { analyzerScale, analyzerBands } = await loadModule(
  new URL("../src/features/console/meters/analyzer-scale.ts", import.meta.url),
);

test("meter inspection and context actions agree at both edges and across display scales", () => {
  for (const dpr of [1, 1.25, 2]) {
    const gap = 2 * dpr;
    const width = 510 * dpr;
    assert.equal(meterColumn(-1, width, gap, 32), 0);
    for (let index = 0; index < 32; index++) {
      const x = (16 * index + 7) * dpr;
      assert.equal(meterColumn(x, width, gap, 32), index);
    }
    assert.equal(meterColumn(width + 1, width, gap, 32), 31);
  }
  const events = [];
  const bus = {
    closest: () => bus,
    dataset: { meterKind: "bus" },
    getAttribute: (key) => (key === "aria-valuenow" ? "11" : "16"),
    dispatchEvent: (event) => events.push(event.type),
  };
  assert.deepEqual(getMeterTarget(bus), { kind: "bus", index: 10 });
  clearMeterPeaks(bus);
  assert.deepEqual(events, [CLEAR_METER_PEAKS]);
  bus.dataset.meterKind = "input";
  assert.deepEqual(getMeterTarget(bus), { kind: "input", index: 10 });
  bus.dataset.meterKind = "unknown";
  assert.equal(getMeterTarget(bus), null);
  bus.dataset.meterKind = "master";
  assert.deepEqual(getMeterTarget(bus), { kind: "master" });
});

const screen = {
  activeTab: "meters",
  activeMode: null,
  activeMeterTab: "channels",
  activeRoutingTab: "inputs",
  activeHomeTab: "eq",
  rackVisible: true,
};

test("meter detail taps follow the visible page and release on overlays", () => {
  for (const activeMeterTab of ["channels", "buses", "rta"])
    assert.equal(meterView({ ...screen, activeMeterTab }), "off");
  for (const activeMeterTab of ["fx", "io"]) {
    assert.equal(meterView({ ...screen, activeMeterTab }), activeMeterTab);
    assert.equal(meterView({ ...screen, activeMeterTab, activeMode: "utility" }), "off");
  }
  const config = { ...screen, activeTab: "home", activeHomeTab: "config" };
  assert.equal(meterView(config, { kind: "channel", index: 31 }), "io");
  assert.equal(meterView(config, { kind: "bus", index: 0 }), "off");
  assert.equal(
    meterView({ ...config, activeMode: "utility" }, { kind: "channel", index: 31 }),
    "off",
  );
  assert.equal(meterView({ ...screen, activeTab: "effects" }), "fx");
  assert.equal(meterView({ ...screen, activeTab: "effects", rackVisible: false }), "off");
  for (const activeRoutingTab of ["inputs", "outputs", "taps"])
    assert.equal(
      meterView({ ...screen, activeTab: "routing", activeRoutingTab }),
      activeRoutingTab === "taps" ? "off" : "io",
    );
});

test("the RTA follows channels, buses and Main LR independently of the EQ overlay", () => {
  const eq = { ...screen, activeTab: "home" };
  const rta = { ...screen, activeMeterTab: "rta" };
  for (const target of [
    { kind: "channel", index: 31 },
    { kind: "bus", index: 15 },
    { kind: "master" },
  ]) {
    assert.equal(analyzerTarget(rta, target, false), target);
    assert.equal(analyzerTarget({ ...rta, activeMode: "mute-groups" }, target, true), null);
    assert.equal(analyzerTarget(eq, target, true), target.kind === "master" ? null : target);
    assert.equal(analyzerTarget(eq, target, false), null);
    assert.equal(analyzerTarget({ ...eq, activeHomeTab: "home" }, target, true), null);
  }
});

test("the RTA's 48 log band centers respect the engine Nyquist and 22 kHz ceiling", () => {
  assert.equal(analyzerBands, 48);
  for (const rate of [32000, 44100, 48000, 96000]) {
    const { center, position, maximum } = analyzerScale(rate);
    assert.equal(maximum, Math.min(rate / 2 - 1, 22000));
    assert.equal(position(20), 0);
    for (let i = 0; i < analyzerBands; i++) {
      assert.ok(center(i) < maximum);
      assert.ok(Math.abs(position(center(i)) - (i + 0.5) / analyzerBands) < 1e-9);
    }
  }
});
