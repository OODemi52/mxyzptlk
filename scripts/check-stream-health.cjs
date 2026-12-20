// Force independent failures in WebKit without connecting audio hardware.
const assert = require("node:assert/strict");
const { exercise, button, writes } = require("./operator-fixture.cjs");

async function checkStreamHealth(page) {
  const ready = page.getByText("Program running", { exact: true });
  const stale = page.getByRole("alert").filter({ hasText: "Meters unavailable" });
  const health = button(page, "Open audio diagnostics");
  await ready.waitFor();
  await health.click();
  await button(page, "Configure Monitor").getByText("USB Headset").waitFor();
  await page.evaluate(() => {
    const bridge = window.__TAURI_INTERNALS__;
    const invoke = bridge.invoke;
    const test = (window.healthTest = {
      heldList: 0,
      heldSignals: 0,
      reads: 0,
      blockMeters: false,
      holdStatus: false,
      overloads: 0,
      tick: () => document.dispatchEvent(new Event("visibilitychange")),
    });
    bridge.invoke = async (cmd, args) => {
      if (cmd === "list_output_devices" && test.holdList) {
        test.heldList++;
        await new Promise((resolve) => (test.releaseList = resolve));
        return [{ id: "usb", name: "Obsolete name" }];
      }
      if (cmd === "get_signal_snapshot" && test.blockMeters) {
        test.heldSignals++;
        await new Promise((resolve) => (test.releaseSignal = resolve));
      }
      if (cmd === "get_audio_io_state" && test.holdStatus) {
        test.reads++;
        await new Promise((resolve) => (test.releaseStatus = resolve));
      }
      const result = await invoke(cmd, args);
      if (cmd === "get_audio_io_state")
        Object.assign(result, {
          monitor_overloads: test.overloads,
          monitor_generation: test.overloads + 1,
        });
      return result;
    };
    test.holdList = true;
    test.tick();
  });
  await page.waitForFunction(() => !!window.healthTest.releaseList);
  // The slow driver's list must not block a new diagnostic poll or queue
  // unbounded device enumeration. The delayed result belongs to an old stream.
  await page.evaluate(() => {
    window.healthTest.overloads = 1;
    window.healthTest.tick();
  });
  await page.locator('[data-counter="monitor_overloads"][data-warning="true"]').waitFor();
  assert.equal(await page.evaluate(() => window.healthTest.heldList), 1);
  await page.evaluate(() => {
    const t = window.healthTest;
    t.holdList = false;
    t.releaseList();
    t.blockMeters = true;
  });
  await stale.waitFor();
  assert.equal(await ready.count(), 0);
  assert.equal(await page.evaluate(() => window.healthTest.heldSignals), 1);
  assert.equal(await page.getByText("Obsolete name").count(), 0);
  await button(page, "Configure Monitor").getByText("USB Headset").waitFor();
  await page.evaluate(() => {
    const t = window.healthTest;
    t.blockMeters = false;
    t.releaseSignal();
  });
  await ready.waitFor();
  await stale.waitFor({ state: "hidden" });
  await page.evaluate(() => {
    const t = window.healthTest;
    t.holdStatus = true;
    t.tick();
  });
  await page.waitForFunction(() => !!window.healthTest.releaseStatus);
  await button(page, "Audio status unavailable · Retry").waitFor({ timeout: 9500 });
  assert.equal(await page.evaluate(() => window.healthTest.reads), 1);
  await page.evaluate(() => {
    const t = window.healthTest;
    t.holdStatus = false;
    t.releaseStatus();
  });
  await ready.waitFor();
  await page.locator('[data-counter="monitor_overloads"][data-warning="true"]').waitFor();
  assert.deepEqual(await writes(page), []);
}
exercise(checkStreamHealth, [
  [1200, 760],
  [1920, 1080],
]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
