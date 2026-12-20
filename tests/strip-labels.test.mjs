import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const { getStripColorTokens, STRIP_COLOR_ORDER } = await loadModule(
  new URL("../src/features/routing/strip-colors.ts", import.meta.url),
);
const { filterIconSections, getStripIconLabel, ICON_SECTIONS, STRIP_ICON_ORDER } = await loadModule(
  new URL("../src/features/routing/strip-icon-catalog.ts", import.meta.url),
);
const { editedLabel, recentChoices } = await loadModule(
  new URL("../src/features/console/setup/strip-labels.ts", import.meta.url),
);
const { getSendIdentity } = await loadModule(
  new URL("../src/features/routing/strip-identity.ts", import.meta.url),
);

test("send labels distinguish matching names while keeping default slots concise", () => {
  assert.equal(getSendIdentity("channel", 31, "Channel 32").title, "CH 32");
  assert.equal(getSendIdentity("bus", 0, "Bus 1").title, "Bus 1");
  assert.equal(getSendIdentity("channel", 2, "iEM").title, "CH 3 · iEM");
  assert.equal(getSendIdentity("bus", 6, "iEM").title, "Bus 7 · iEM");
  assert.equal(getSendIdentity("bus", 7, "iEM").title, "Bus 8 · iEM");
});

test("the UI offers precisely the colors and icons accepted by the engine", async () => {
  const source = await readFile(
    new URL("../src-tauri/crates/audio-engine/src/routing/routes.rs", import.meta.url),
    "utf8",
  );
  for (const [name, choices] of [
    ["StripColor", STRIP_COLOR_ORDER],
    ["StripIcon", STRIP_ICON_ORDER],
  ]) {
    const variants = source
      .match(new RegExp(`pub enum ${name} \\{([^}]+)\\}`))[1]
      .split(",")
      .map((token) => token.trim())
      .filter(Boolean);
    assert.deepEqual([...choices].sort(), variants.sort());
  }
  assert.ok(STRIP_COLOR_ORDER.length >= 24);
  assert.ok(STRIP_ICON_ORDER.length >= 73);
  assert.equal(new Set(STRIP_ICON_ORDER.map(getStripIconLabel)).size, STRIP_ICON_ORDER.length);
  assert.deepEqual(
    ICON_SECTIONS.flatMap(({ icons }) => icons),
    STRIP_ICON_ORDER.filter((icon) => icon !== "None"),
  );
});

test("strip swatches are unique and keep the dark check and colored glyph readable", () => {
  const accents = STRIP_COLOR_ORDER.map((color) => getStripColorTokens(color).accent);
  assert.equal(new Set(accents).size, accents.length);
  const luminance = (rgb) =>
    rgb.reduce((sum, component, index) => {
      const value = component / 255;
      const linear = value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      return sum + linear * [0.2126, 0.7152, 0.0722][index];
    }, 0);
  for (const accent of accents) {
    const rgb = accent.match(/[\da-f]{2}/gi).map((hex) => parseInt(hex, 16));
    const onDark = (background) => (luminance(rgb) + 0.05) / (luminance(background) + 0.05);
    assert.ok(onDark([9, 10, 15]) >= 4.5, accent);
    const tinted = rgb.map((value, index) => value * 0.18 + [28, 29, 33][index] * 0.82);
    assert.ok(onDark(tinted) >= 3, accent);
  }
});

test("icon search understands stage names, equipment aliases and mixed case", () => {
  const find = (query) => filterIconSections(query).flatMap(({ icons }) => icons);
  for (const [query, expected] of [
    [" bGv ", "Backing"],
    ["pastor lav", "Lapel"],
    ["Hi Hat", "HiHat"],
    ["KEys", "PianoKeys"],
    ["drums snare", "Snare"],
    ["OBS", "Broadcast"],
    ["imac", "Computer"],
    ["IEM", "InEar"],
    ["talkback", "Talkback"],
  ])
    assert.ok(find(query).includes(expected), query);
  assert.deepEqual(find("xyzzy"), []);
  assert.equal(find(" ").length, STRIP_ICON_ORDER.length - 1);
});

test("the last four choices are unique and malformed history cannot select unsupported artwork", () => {
  const choices = ["Blue", "Lime", "Red", "Blue", "Cyan", "Pink", {}, "NoSuchColor"];
  assert.deepEqual(recentChoices(STRIP_COLOR_ORDER, choices, "Red"), [
    "Red",
    "Blue",
    "Lime",
    "Cyan",
  ]);
  assert.deepEqual(recentChoices(STRIP_ICON_ORDER, ["NoSuchIcon", "None", "Bass"], "None"), [
    "Bass",
  ]);
  assert.deepEqual(recentChoices(STRIP_ICON_ORDER, { icons: ["Lapel"] }), []);
});

test("name edits retain casing, trim outer spaces and only submit changed label fields", () => {
  const current = { name: "Pastor HH", color: "Mint", icon: "Lapel" };
  assert.deepEqual(editedLabel(current, { name: "  Pastor HH " }, "Channel 4"), {});
  assert.deepEqual(
    editedLabel(current, { name: "  PaStOr hh ", icon: "None", color: "Mint" }, "Channel 4"),
    { name: "PaStOr hh", icon: "None" },
  );
  assert.deepEqual(editedLabel(current, { name: "   " }, "Bus 7"), { name: "Bus 7" });
});
