// Validate both directions of Sends on Faders, independently of physical I/O.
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

async function sendMode(page) {
  const master = page.locator('[data-strip-kind="master"]');
  const row = page.locator(".strip-row");
  const inspector = page.locator(".inspector");
  const consoleScreen = page.locator(".console-screen");
  const exit = page.locator(".send-mode-key");
  const level = (label) => row.getByRole("group", { name: label, exact: true });
  const assertNormal = async () => {
    assert.equal(await row.getAttribute("data-sends"), "false");
    assert.equal(await exit.count(), 0);
    assert.equal(await row.locator('[aria-label*="Mute send from"]').count(), 0);
  };
  await select(page);
  await button(master, "Sends on faders").click();
  await button(master, "Exit sends on faders").waitFor();
  await button(page, "Exit sends from CH 1").waitFor();
  await level("Bus 1 send from channel 1").waitFor();
  assert.equal(await row.getAttribute("data-sends"), "true");
  const strip = row.locator(".fader-strip").first();
  const mute = button(strip, "Mute send from channel 1 to bus 1");
  await right(mute);
  await page.getByRole("menu", { name: /CH 1 · Lead → BUS 1 · Bus 1/ }).waitFor();
  await page.keyboard.press("Escape");
  await button(page, "Buses 9-16").click();
  await level("Bus 9 send from channel 1").waitFor();
  await button(page, "Buses 1-8").click();
  await level("Bus 1 send from channel 1").waitFor();
  assert.deepEqual(await writes(page), []);
  const value = strip.locator(".fader-control .numeric-readout");
  const field = strip.locator("input.numeric-readout");
  await value.dblclick();
  await field.fill("-12 dB");
  await field.press("Enter");
  const sent = await writes(page);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], "set_send_level");
  assert.equal(sent[0][1].busIndex, 0);
  assert.equal(sent[0][1].channelIndex, 0);
  assert.ok(Math.abs(sent[0][1].level - 10 ** (-12 / 20)) < 1e-6);
  await mute.click();
  assert.deepEqual(await writes(page), [
    ["set_send_enabled", { channelIndex: 0, busIndex: 0, enabled: false }],
  ]);
  await master.getByText(/^select$/i).click();
  await assertNormal();
  assert.ok(await button(master, "Sends on faders").isDisabled());
  await button(page, "Channels 1-8").click();
  await select(page);
  await assertNormal();
  await tab(consoleScreen, "SENDS");
  await button(consoleScreen, "9–16").click();
  await consoleScreen.locator(".send-destination").nth(4).click();
  await button(inspector, "Sends on faders").click();
  await level("Bus 13 send from channel 1").waitFor();
  await button(page, "Expand bank to 16 faders").click();
  assert.equal(await row.locator(".fader-strip").count(), 16);
  await level("Bus 1 send from channel 1").waitFor();
  await level("Bus 16 send from channel 1").waitFor();
  await button(page, "Return to console").click();
  await exit.click();
  await assertNormal();
  await button(page, "Buses 1-8").click();
  await select(page);
  await button(master, "Sends on faders").click();
  await button(page, "Exit sends to Bus 1").waitFor();
  await level("Channel 1 send to bus 1").waitFor();
  await button(page, "Channels 25-32").click();
  await level("Channel 32 send to bus 1").waitFor();
  await row
    .locator(".fader-strip")
    .last()
    .locator(".fader-control .numeric-readout")
    .press("Shift+F10");
  await page.getByRole("menu", { name: /CH 32 .*→ BUS 1 / }).waitFor();
  await page.keyboard.press("Escape");
  await button(page, "Buses 1-8").click();
  await assertNormal();
  await button(master, "Sends on faders").click();
  await level("Channel 32 send to bus 1").waitFor();
  await select(page, 7);
  await assertNormal();
  assert.deepEqual(
    await writes(page),
    [],
    "navigation and selection must not change gains, mutes or sends",
  );
}

async function rawPatch(page) {
  await select(page);
  await button(page, "METERS").click();
  await tab(page, "I/O");
  const raw = page.locator('canvas[data-meter-kind="input"]');
  await raw.press("Home");
  await raw.press("Shift+F10");
  const menu = page.getByRole("menu");
  assert.equal(await menu.getAttribute("aria-label"), "Input 1 · Before patch");
  assert.match(await menu.innerText(), /No assigned channels/);
  assert.equal(await menuItem(page, /Inspect CH/).count(), 0);
  await page.keyboard.press("Escape");
  for (let step = 0; step < 3; step++) await raw.press("ArrowRight");
  await raw.press("Shift+F10");
  assert.equal(await menu.getAttribute("aria-label"), "Input 4 · Before patch");
  assert.equal(await menu.getByRole("menuitem", { name: /^Inspect CH/ }).count(), 2);
  await menuItem(page, /Inspect CH 1 · Lead/).waitFor();
  await menuItem(page, /Inspect CH 4 ·/).click();
  await page.getByRole("tab", { name: "CONFIG", selected: true }).waitFor();
  assert.match(await page.locator(".inspector-heading").innerText(), /CH 4/);
  assert.deepEqual(
    await writes(page),
    [],
    "inspecting an assigned channel must not change the input patch",
  );
}
async function checkSendsAndSources(page) {
  await sendMode(page);
  await rawPatch(page);
}
exercise(checkSendsAndSources, [
  [1200, 760],
  [1920, 1080],
]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
