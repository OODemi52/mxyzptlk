const assert = require("node:assert/strict");
const {
  exercise,
  button,
  menuItem,
  tab,
  right,
  writes,
  select,
} = require("./operator-fixture.cjs");

async function checkPresets(page) {
  const key = page.keyboard;
  const dialog = page.getByRole("dialog");
  const dismiss = async () => {
    await key.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  };
  const press = (name) => button(page, name).click();
  const choose = (name) => menuItem(page, name).click();
  const apply = async () => {
    await button(dialog, "Apply changes").click();
    await dialog.waitFor({ state: "hidden" });
  };
  await select(page);
  await right(button(page, "Open Dynamics"));
  await choose("Copy Dynamics");
  await tab(page, "GATE");
  await press("Inspector actions");
  assert.ok(await menuItem(page, /Paste/).isDisabled(), "no cross-processor paste");
  await key.press("Escape");
  await press("Buses 9-16");
  const bus = button(page, "Bus 15 actions");
  await right(bus);
  await choose(/Paste Dynamics/);
  assert.match(await dialog.innerText(), /BUS 15/);
  assert.match(await dialog.innerText(), /Linked pair 15\/16/);
  await dismiss();
  assert.deepEqual(await writes(page), [], "no writes on right-click or preview");
  await right(bus);
  await choose(/Paste Dynamics/);
  await apply();
  const [[event, args], ...more] = await writes(page);
  assert.equal(event, "apply_processing");
  assert.deepEqual(args.target, { kind: "bus", index: 14 });
  assert.deepEqual(Object.keys(args.change), ["dynamics"]);
  assert.deepEqual(Object.keys(args.expected), ["dynamics"]);
  assert.equal(args.change.dynamics.ratio, 2.5);
  assert.equal(args.expected.dynamics.enabled, false);
  assert.deepEqual(more, []);
  await press("Channels 1-8");
  await tab(page, "EQ");
  await right(page.locator(".eq-point").nth(2));
  await choose("Reset this band");
  assert.match(await dialog.innerText(), /Low mid/);
  await dismiss();
  await right(page.locator(".eq-band").nth(2));
  await choose("Save as preset");
  await page.getByLabel("Preset name").fill("Lead EQ");
  await button(dialog, "Save preset").click();
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem("mxyzptlk-presets-v1")));
  assert.deepEqual(Object.keys((await read())[0].data.settings), ["eq"]);
  await press("UTILITY");
  await choose("Browse presets");
  const library = page.locator(".preset-library");
  assert.equal(await button(library, "EQ").getAttribute("aria-pressed"), "true");
  await button(library, "Save current").click();
  await page.getByLabel("Preset name").fill("lead eq");
  await button(dialog, "Save preset").click();
  assert.match(await dialog.innerText(), /already exists/);
  await dismiss();
  await button(library, "All").click();
  await button(library, "Review Flat strip").click();
  await button(dialog, "Gate").click();
  await button(dialog, "EQ").click();
  assert.doesNotMatch(await dialog.locator("tbody").innerText(), /Gate|cut|mid/);
  assert.deepEqual(await writes(page), []);
  await apply();
  const [flat] = await writes(page);
  assert.deepEqual(Object.keys(flat[1].change), ["dynamics"]);
  assert.equal(flat[1].change.dynamics.enabled, false);
  await select(page, 1);
  await button(library, "Review Lead EQ").click();
  assert.match(await dialog.innerText(), /CH 2 · Keys L/);
  await page.evaluate(() => (window.desk.fail = "apply_processing"));
  await button(dialog, "Apply changes").click();
  await dialog.locator('[role="alert"]').waitFor();
  assert.match(await dialog.innerText(), /Review again/);
  assert.ok(await button(dialog, "Apply changes").isDisabled());
  assert.doesNotMatch(await dialog.innerText(), /frequency_hz/);
  await dismiss();
  assert.equal((await writes(page)).length, 1);
  await button(library, "Review Lead EQ").click();
  await apply();
  const [paste] = await writes(page);
  assert.deepEqual(paste[1].target, { kind: "channel", index: 1 });
  assert.deepEqual(Object.keys(paste[1].change), ["eq"]);
  assert.equal(paste[1].change.eq[2].gain_db, -1.5);
  await right(button(library, "Review Lead EQ"));
  await choose("Delete preset");
  await dismiss();
  assert.equal((await read()).length, 1);
  await button(library, "Lead EQ actions").click();
  await choose("Delete preset");
  await button(dialog, "Delete preset").click();
  assert.equal((await read()).length, 0);
  assert.deepEqual(await writes(page), []);

  await button(library, "Delay").click();
  await button(library, "Review Ping pong").click();
  assert.match(await dialog.innerText(), /Bus 15.*-12.5 dB/);
  await apply();
  const [tone] = await writes(page);
  assert.equal(tone[0], "apply_effect_tone");
  assert.equal(tone[1].expected.settings.return_gain_db, -12.5);
  assert.deepEqual(tone[1].change, {
    effect: "delay",
    settings: { time_ms: 480, feedback: 0.42, width: 1 },
  });
  await press("EFFECTS");
  await press("Delay actions");
  await choose("Copy Delay tone");
  await press("Reverb actions");
  assert.ok(await menuItem(page, /Paste/).isDisabled());
  await key.press("Escape");
  await press("Delay actions");
  await choose(/Paste Delay/);
  assert.match(await dialog.innerText(), /already match/);
  assert.ok(await button(dialog, "Apply changes").isDisabled());
  await dismiss();
  await press("LIBRARY");
  await button(library, "Input patch").click();
  await button(library, "Save live patch").click();
  await page.getByLabel("Preset name").fill("Service patch");
  await button(dialog, "Save preset").click();
  await button(library, "Review One to one").click();
  const review = page.locator(".patch-review");
  await review.waitFor();
  assert.match(await review.innerText(), /Input 4/);
  assert.deepEqual(await writes(page), []);
  await press("Back to patch");
  await press("LIBRARY");
  await button(library, "Review One to one").click();
  assert.match(await dialog.innerText(), /existing patch/);
  await dismiss();
  await press("ROUTING");
  await press("Review 1");
  await press("Apply 1 change");
  await review.waitFor({ state: "hidden" });
  const [patch] = await writes(page);
  assert.equal(patch[0], "apply_input_patch");
  assert.equal(patch[1].expectedSources[0].channel_index, 3);
  assert.equal(patch[1].sources[0].channel_index, 0);
  assert.deepEqual(patch[1].sources.slice(1), patch[1].expectedSources.slice(1));
  await page.reload();
  await press("LIBRARY");
  await press("Presets");
  await button(library, "Input patch").click();
  assert.ok(await button(library, "Review Service patch").isVisible());
  assert.deepEqual(await writes(page), []);
}

exercise(checkPresets, [
  [1200, 760],
  [1920, 1080],
]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
