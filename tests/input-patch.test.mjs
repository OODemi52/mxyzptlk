import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const { sourceIndex, samePatch, patchInputs, inspectPatch } = await loadModule(
  new URL("../src/features/routing/input-patch.ts", import.meta.url),
);
const input = (channel_index) => ({ kind: "input_channel", channel_index });
const live = Array.from({ length: 32 }, (_, index) => input(index));

test("staging and reverting a bank never touches the live input map", () => {
  const draft = patchInputs(live, 8, 24, 8);
  assert.deepEqual(draft.map(sourceIndex).slice(8, 16), [24, 25, 26, 27, 28, 29, 30, 31]);
  assert.deepEqual(draft.slice(0, 8), live.slice(0, 8));
  assert.deepEqual(draft.slice(16), live.slice(16));
  assert.equal(samePatch(live, draft), false);
  assert.equal(samePatch(live, patchInputs(draft, 8, 8, 8)), true);
  assert.equal(sourceIndex(live[8]), 8);
});

test("shared inputs include channels outside the edited bank and ignore Off", () => {
  const draft = patchInputs(patchInputs(patchInputs(live, 0, 17), 2, 17), 24, null, 8);
  const preview = inspectPatch(live, draft, 16);
  assert.deepEqual(preview.changes, [0, 2, 24, 25, 26, 27, 28, 29, 30, 31]);
  assert.equal(preview.shared, 1);
  assert.deepEqual(preview.users.get(17), [0, 2, 17]);
  assert.equal(preview.users.has(null), false);
  assert.equal(preview.unavailable, 10);
  assert.equal(inspectPatch(live, draft, 0).unavailable, 24);
  assert.equal(sourceIndex(draft[31]), null);
});

test("source zero is distinct from Off, invalid ranges never stage partial patches", () => {
  const off = patchInputs(live, 0, null);
  assert.equal(samePatch(off, live), false);
  assert.equal(samePatch(live, live.slice(0, 31)), false);
  assert.equal(samePatch(patchInputs(off, 0, 0), live), true);
  for (const args of [
    [31, 0, 2],
    [0, 31, 2],
    [-1, 2],
    [0, -1],
    [0, 0.5],
    [2, null, -1],
    [0, 0, NaN],
  ]) {
    assert.equal(patchInputs(live, ...args), live);
  }
});
