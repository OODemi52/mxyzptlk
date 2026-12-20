// A shortcut and the full routing page must never disagree about a linked strip.
const assert = require("node:assert/strict");
const { review } = require("./review-prompt.cjs");
const {
  exercise,
  button,
  menuItem,
  tab,
  right,
  writes,
  select,
} = require("./operator-fixture.cjs");

async function controlReview(page) {
  await button(page, "Buses 9-16").click();
  await select(page, 6);
  await tab(page, "MAIN");
  const inspector = page.locator(".inspector");
  const route = page
    .locator(".console-screen")
    .getByRole("switch", { name: "Main LR", exact: true });
  assert.equal(await route.getAttribute("aria-checked"), "true");
  await route.click();
  const message = /Bus 15 and linked Bus 16/;
  assert.match(await review(page), message);
  await button(inspector, "Main LR").click();
  assert.match(await review(page, "Escape"), message);
  assert.deepEqual(await writes(page), []);
  await button(inspector, "Main LR").click();
  await review(page, "Change route");
  assert.deepEqual(await writes(page), [["set_bus_to_master", { busIndex: 14, toMaster: false }]]);
  assert.equal(await route.getAttribute("aria-checked"), "false");
  await select(page, 7);
  assert.equal(await route.getAttribute("aria-checked"), "false");
  const pan = page
    .locator(".strip-row .fader-strip")
    .nth(6)
    .locator('[data-control="pan"].encoder');
  await pan.locator(".numeric-readout").dblclick();
  await pan.locator("input").fill("23L");
  await pan.locator("input").press("Enter");
  assert.deepEqual(await writes(page), [["set_bus_pan", { busIndex: 14, pan: -0.23 }]]);
  assert.equal(await pan.locator("button").innerText(), "23L");
  assert.equal(await inspector.locator('[data-control="pan"].numeric-readout').innerText(), "C");
  await right(pan.locator("[role=slider]"));
  assert.match(await page.getByRole("menu").innerText(), /BUS 15/);
  await menuItem(page, "Center").click();
  assert.deepEqual(await writes(page), [["set_bus_pan", { busIndex: 14, pan: 0 }]]);
  await button(page, "Channels 1-8").click();
  await select(page);
  await route.click();
  assert.deepEqual(await writes(page), [
    ["set_route_to_master", { channelIndex: 0, toMaster: false }],
  ]);
  await tab(page, "DYNAMICS");
  const makeup = inspector.locator('.encoder[data-control="makeup"]');
  await right(makeup);
  const menu = page.getByRole("menu");
  assert.match(await menu.innerText(), /CH 1 · Lead/);
  await menuItem(page, "Enter value").click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input").fill("2.5");
  // Programmatically switch the selection while the native dialog owns focus.
  await page
    .locator(".strip-row .fader-strip")
    .nth(1)
    .getByText(/^select$/i)
    .evaluate((el) => el.click());
  await button(dialog, "Apply").click();
  assert.match(await dialog.innerText(), /target changed/);
  await button(dialog, "Cancel").click();
  assert.deepEqual(await writes(page), []);
  await select(page, 1);
  await tab(page, "EQ");
  await right(inspector.locator('.encoder[data-control="frequency"]'));
  assert.match(await menu.innerText(), /CH 2 · Keys L · (Low|High)/);
  await page.keyboard.press("Escape");
  assert.deepEqual(await writes(page), []);
}

exercise(controlReview, [
  [1200, 760],
  [1920, 1080],
]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
