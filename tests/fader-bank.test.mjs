import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const { bankWindow } = await loadModule(
  new URL("../src/features/fader-bank/utils/bank.ts", import.meta.url),
);

test("wide banks group the correct halves and round trip the original eight", () => {
  for (const index of [0, 1, 2, 3]) {
    const narrow = bankWindow(32, index, false);
    const wide = bankWindow(32, index, true);
    assert.equal(narrow.bankSize, 8);
    assert.equal(wide.bankSize, 16);
    assert.equal(wide.bankCount, 2);
    assert.equal(wide.storedPage(wide.bankIndex), index);
    assert.ok(narrow.visibleIndices.every((i) => wide.visibleIndices.includes(i)));
    assert.equal(wide.storedPage(1 - wide.bankIndex), wide.bankIndex ? 0 : 2);
  }
});

test("bus and partially populated banks never synthesize extra mixer strips", () => {
  assert.deepEqual(
    bankWindow(16, 1, true).visibleIndices,
    Array.from({ length: 16 }, (_, i) => i),
  );
  assert.deepEqual(bankWindow(19, 3, true).visibleIndices, [16, 17, 18]);
  assert.deepEqual(bankWindow(0, 2, true).visibleIndices, []);
  assert.equal(bankWindow(16, 2, false).storedIndex, 1);
});
