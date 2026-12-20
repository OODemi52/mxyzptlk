import assert from "node:assert/strict";
import test from "node:test";

import { loadModule } from "./helpers/load-module.mjs";

const {
  formatSendLevel,
  SEND_MIN_DB,
  sendDbToLevel,
  sendLevelToDb,
} = await loadModule(new URL("../src/features/routing/send-level.ts", import.meta.url));

test("send unity is 0 dB, not 1 dB", () => {
  assert.equal(sendLevelToDb(1), 0);
  assert.equal(sendDbToLevel(0, 1), 1);
  assert.equal(formatSendLevel(1), "0.0 dB");
});

test("half-amplitude send reads approximately -6 dB", () => {
  assert.ok(Math.abs(sendLevelToDb(0.5) - -6.0205999) < 0.000001);
  assert.ok(Math.abs(sendDbToLevel(-6.0205999, 1) - 0.5) < 0.000001);
});

test("the bottom of a send fader is actual silence", () => {
  assert.equal(sendLevelToDb(0), SEND_MIN_DB);
  assert.equal(sendDbToLevel(SEND_MIN_DB, 1), 0);
  assert.equal(formatSendLevel(0), "−∞ dB");
  assert.equal(formatSendLevel(0.001), "-60.0 dB");
  assert.equal(formatSendLevel(0.0001), "-80.0 dB");
});

test("send levels round-trip throughout the usable fader range", () => {
  for (const level of [0.002, 0.01, 0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2]) {
    assert.ok(Math.abs(sendDbToLevel(sendLevelToDb(level), 2) - level) < 1e-10);
  }
});

test("send writes respect the bus limit and reject invalid values", () => {
  assert.equal(sendDbToLevel(12, 1), 1);
  assert.equal(sendDbToLevel(0, 0), 0);
  assert.equal(sendDbToLevel(0, -1), 0);
  assert.equal(sendDbToLevel(NaN, 1), 0);
  assert.equal(sendDbToLevel(Infinity, 1), 0);
  assert.equal(sendDbToLevel(0, Infinity), 0);
  assert.equal(sendLevelToDb(NaN), SEND_MIN_DB);
  assert.equal(sendLevelToDb(-1), SEND_MIN_DB);
});
