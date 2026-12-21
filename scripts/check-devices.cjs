const assert = require("node:assert/strict");
const { exercise, button, tab, writes, menuItem } = require("./operator-fixture.cjs");
const { review } = require("./review-prompt.cjs");

async function devices(page) {
  await page.evaluate(() =>
    window.desk.inputs.push({ id: "2", name: "Test card", is_default: false }),
  );
  await page.locator(".monitor-picker").click();
  await menuItem(page, "Open output settings").click();
  const screen = page.locator(".console-screen");
  const trigger = screen.locator(".select__trigger").first();
  const option = (name) => page.getByRole("option", { name });
  const choose = async (name) => {
    await trigger.click();
    await option(name).click();
  };
  const disarm = async (label) => {
    await screen.getByRole("button", { name: "Disarm", exact: true }).first().click();
    await review(page, label);
  };
  await trigger.click();
  assert.equal(await option(/USB Headset/).getAttribute("aria-disabled"), "true");
  await option(/Program test/).click();
  assert.equal(await page.getByRole("alertdialog").count(), 0);
  assert.deepEqual(await writes(page), [], "Reselecting a working device cannot interrupt it");
  await choose(/Wired phones/);
  assert.match(await review(page), /Program test → Wired phones/);
  assert.deepEqual(await writes(page), []);
  assert.match(await trigger.innerText(), /Program test/);
  await choose(/Wired phones/);
  await page.getByRole("alertdialog").waitFor();
  await page.evaluate(
    () => (window.desk.devices.find((d) => d.id === "phones").name = "New device"),
  );
  await review(page, "Switch Program");
  await screen.getByText(/device changed or disconnected/).waitFor();
  assert.deepEqual(await writes(page), [], "IDs that now point at another device cannot be used");
  await choose(/New device/);
  await review(page, "Switch Program");
  await page.waitForFunction(() => window.desk.program === "phones");
  assert.deepEqual(await writes(page), [["set_output_device", { deviceId: "phones" }]]);
  assert.equal(await page.evaluate(() => window.desk.monitor), "usb");
  await disarm("Disarm Program");
  await page.waitForFunction(() => window.desk.program === null);
  assert.deepEqual(await writes(page), [["clear_output_device", {}]]);
  await choose(/Program test/);
  await page.waitForFunction(() => window.desk.program === "program");
  assert.deepEqual(await writes(page), [["set_output_device", { deviceId: "program" }]]);
  await tab(page, "Input");
  await choose(/Test card/);
  assert.match(await review(page), /USB card → Test card/);
  assert.deepEqual(await writes(page), []);
  await choose(/Test card/);
  await review(page, "Switch input");
  await page.waitForFunction(() => window.desk.input === "2");
  assert.deepEqual(await writes(page), [["set_input_device", { deviceId: "2" }]]);
}
exercise(devices, [
  [1200, 760],
  [1920, 1080],
]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
