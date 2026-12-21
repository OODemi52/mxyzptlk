const assert = require("node:assert/strict");
const {
  exercise,
  button,
  menuItem,
  right,
  writes,
  select,
  tab,
} = require("./operator-fixture.cjs");
const { review } = require("./review-prompt.cjs");

async function checkNavigation(page) {
  const key = page.keyboard;
  const screen = page.locator(".console-screen");
  const menu = page.getByRole("menu");
  const choose = async (trigger, item) => {
    await right(trigger === "Monitor" ? page.locator(".monitor-picker") : button(page, trigger));
    const rect = await menu.boundingBox();
    const size = page.viewportSize();
    assert.ok(
      rect &&
        rect.x > 0 &&
        rect.y > 0 &&
        rect.x + rect.width < size.width &&
        rect.y + rect.height < size.height,
    );
    await menuItem(page, item).click();
    await menu.waitFor({ state: "hidden" });
  };
  const current = async (name) => {
    await screen.getByRole("tab", { name, exact: true, selected: true }).waitFor();
  };
  await select(page);
  for (const [target, item, section] of [
    ["HOME", "Dynamics", "DYNAMICS"],
    ["METERS", "Bus meters", "Buses"],
    ["ROUTING", "Input patch", "Input patch"],
    ["SETUP", "Strip labels", "Labels"],
    ["EFFECTS", "Chorus", "Chorus"],
    ["Monitor", "I/O meters", "I/O"],
    ["Monitor", "Audio diagnostics", "Diagnostics"],
  ]) {
    await choose(target, item);
    await current(section);
  }
  await choose("MUTE GRP", "8 · Group 8");
  assert.equal(await page.getByRole("textbox", { name: "Group name" }).inputValue(), "Group 8");
  await choose("LIBRARY", "Presets");
  assert.equal(await button(screen, "Presets").getAttribute("aria-pressed"), "true");
  await choose("Open Recorder", "Recorded sessions");
  assert.equal(await button(screen, "Recordings").getAttribute("aria-pressed"), "true");
  await choose("Open Profiles", "Mix profiles");
  assert.equal(await button(screen, "Mix profiles").getAttribute("aria-pressed"), "true");
  await choose("Monitor", "Open output settings");
  await current("Output");
  for (const [index, expected] of [
    [0, /Disarm Program output/],
    [1, /Disarm monitor output/],
  ]) {
    await screen.getByRole("button", { name: "Disarm", exact: true }).nth(index).click();
    assert.match(await review(page), expected);
  }
  await tab(page, "Input");
  await button(screen, "Disarm").click();
  assert.match(await review(page, "Escape"), /Disarm mixer input/);
  assert.deepEqual(
    await writes(page),
    [],
    "Console menus and canceled decisions have no live writes",
  );

  // A headset disappears after review has begun. Check it again at apply.
  await button(page, "Expand bank to 16 faders").click();
  await page.locator(".monitor-picker").click();
  await menuItem(page, "Use system default now").click();
  await page.getByRole("alertdialog").waitFor();
  await page.evaluate(() => {
    window.desk.devices = window.desk.devices.filter((d) => d.id !== "phones");
  });
  await review(page, "Switch monitor");
  await page
    .locator(".notice.failure")
    .filter({ hasText: /disconnected/ })
    .waitFor();
  assert.deepEqual(await writes(page), []);
  assert.equal(await page.evaluate(() => window.desk.monitor), "usb");
  assert.equal(await page.locator(".strip-row .fader-strip").count(), 16);
  await choose("Monitor", "Output paths");
  await current("Outputs");
  assert.equal(await page.locator(".strip-row .fader-strip").count(), 8);

  // A real pointer capture must never turn a secondary click into a live edit.
  await button(page, "HOME").click();
  const dial = page.locator(".inspector .dial").first();
  const box = await dial.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await dial.dispatchEvent("contextmenu", { bubbles: true, button: 2 });
  assert.equal(await menu.count(), 0);
  await page.mouse.up();
  assert.deepEqual(await writes(page), []);
  await button(page, "METERS").click();
  await tab(page, "Channels");
  const row = screen.locator(".meter-row canvas").first();
  await row.focus();
  await key.press("End");
  await key.press("Shift+F10");
  assert.match(await menu.getAttribute("aria-label"), /CH 32/);
  await menu.locator(":focus").waitFor();
  await key.press("Escape");
  await menu.waitFor({ state: "hidden" });
  await row.and(page.locator(":focus")).waitFor();
  assert.deepEqual(await writes(page), []);
}
exercise(checkNavigation, [
  [1200, 760],
  [1920, 1080],
]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
