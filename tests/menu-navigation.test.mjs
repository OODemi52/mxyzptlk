import test from "node:test";
import assert from "node:assert/strict";
import { loadModule } from "./helpers/load-module.mjs";
const { menuPosition, nextMenuIndex } = await loadModule(
  new URL("../src/components/ui/actions/position.ts", import.meta.url),
);

test("the action menu stays reachable at all four window edges", () => {
  for (const x of [-5, 0, 270, 1200, 1250])
    for (const y of [0, 190, 760, 880]) {
      const { top, left } = menuPosition(x, y, 365, 625, 1200, 760);
      assert.ok(top >= 8 && left >= 8);
      assert.ok(top + 625 <= 752 && left + 365 <= 1192);
    }
});

test("menu arrows skip unavailable actions, wrap around and handle a disabled list", () => {
  const enabled = [false, true, true, false, true, false];
  assert.equal(nextMenuIndex(enabled, 1, "ArrowUp"), 4);
  assert.equal(nextMenuIndex(enabled, 4, "ArrowDown"), 1);
  assert.equal(nextMenuIndex(enabled, 2, "ArrowDown"), 4);
  assert.equal(nextMenuIndex(enabled, 1, "End"), 4);
  assert.equal(nextMenuIndex(enabled, 4, "Home"), 1);
  assert.equal(nextMenuIndex([false], 0, "ArrowDown"), -1);
});
