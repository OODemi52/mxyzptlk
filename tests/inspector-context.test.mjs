import assert from "node:assert/strict";
import test from "node:test";

import { loadModule } from "./helpers/load-module.mjs";

const { getInspectorContext } = await loadModule(
  new URL("../src/features/inspector/context.ts", import.meta.url),
);

test("console modes override the tab beneath them", () => {
  assert.equal(getInspectorContext("home", "utility", "eq", "channel"), "recording");
  assert.equal(getInspectorContext("home", "mute-groups", "gate", "channel"), "mute-groups");
});

test("the inspector follows the selected channel or bus processing page", () => {
  for (const target of ["channel", "bus"]) {
    for (const tab of ["gate", "dynamics", "eq", "sends"]) {
      assert.equal(getInspectorContext("home", null, tab, target), tab);
    }
  }
});

test("master selection shows actual output controls, not unavailable channel EQ", () => {
  for (const tab of ["home", "config", "eq", "gate", "dynamics", "sends", "main"]) {
    assert.equal(getInspectorContext("home", null, tab, "master"), "mix");
  }
});

test("routing and input controls do not treat buses as input channels", () => {
  assert.equal(getInspectorContext("routing", null, "home", "channel"), "input");
  assert.equal(getInspectorContext("routing", null, "home", "bus"), "mix");
  assert.equal(getInspectorContext("home", null, "config", "bus"), "mix");
});

test("effects controls follow the rack regardless of the selected strip", () => {
  for (const strip of ["channel", "bus", "master"]) {
    assert.equal(getInspectorContext("effects", null, "eq", strip), "effects");
    assert.equal(getInspectorContext("effects", "utility", "eq", strip), "recording");
  }
});

test("unrelated console pages do not leave stale EQ controls visible", () => {
  for (const kind of ["channel", "bus", "master"]) {
    assert.equal(getInspectorContext("meters", null, "eq", kind), "mix");
  }
  for (const tab of ["setup", "library"]) {
    assert.equal(getInspectorContext(tab, null, "eq", "channel"), "monitor");
  }
});
