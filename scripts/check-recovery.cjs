// Simulate a native recovery without reading a session or arming a device.
const assert = require("node:assert/strict");
const { exercise, button, writes } = require("./operator-fixture.cjs");

async function checkRecovery(page, width) {
  const warning =
    width === 1200 ? "Backup mix restored · devices off" : "Mix unavailable · outputs muted";
  await page.evaluate((message) => {
    Object.assign(window.desk, { program: null, monitor: null, input: null, polls: 0 });
    const bridge = window.__TAURI_INTERNALS__;
    const invoke = bridge.invoke;
    bridge.invoke = async (cmd, args) => {
      const result = await invoke(cmd, args);
      if (cmd !== "get_audio_io_state") return result;
      window.desk.polls++;
      return { ...result, startup_warning: message, monitor_status: "stopped" };
    };
    document.dispatchEvent(new Event("visibilitychange"));
  }, warning);
  const notice = page.getByRole("alert").filter({ hasText: warning });
  await notice.waitFor();
  const message = notice.getByText(warning, { exact: true });
  assert.match(await message.getAttribute("title"), /routing.*Setup/);
  assert.ok(await message.evaluate((el) => el.clientWidth >= el.scrollWidth));

  if (width === 1200) {
    await button(notice, "Review profiles").click();
    assert.equal(await button(page, "Open Profiles").getAttribute("aria-current"), "page");
  } else {
    await button(notice, "Dismiss startup warning").click();
    assert.equal(await button(page, "Open Mix").getAttribute("aria-current"), "page");
  }
  await button(page, "Set up Mixer input").waitFor();
  await button(page, "Set up Program output").waitFor();
  const polls = await page.evaluate(() => {
    const count = window.desk.polls;
    document.dispatchEvent(new Event("visibilitychange"));
    return count;
  });
  await page.waitForFunction((count) => window.desk.polls > count, polls);
  assert.equal(await notice.count(), 0);
  assert.deepEqual(
    await writes(page),
    [],
    "Review and dismissal must leave the live mix untouched",
  );
}

exercise(checkRecovery, [
  [1200, 760],
  [1920, 1080],
]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
