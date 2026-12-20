// Keep a reference just past each screen change, as WebKit can do when
// canceling a transition. No timers, RSS thresholds or forced GC required.
const assert = require("node:assert/strict");
const { exercise, select, button, tab, right, menuItem } = require("./operator-fixture.cjs");

async function checkScreenLifetime(page) {
  const screen = page.locator(".console-screen");
  const key = (name) => button(page, name).click();
  const tabKey = (name) => tab(screen, name);
  const remember = async (expected) => {
    await page.waitForFunction((n) => {
      const plots = Array.from(document.querySelectorAll(".console-screen canvas"));
      return plots.length === n && plots.every((plot) => plot.width && plot.height);
    }, expected);
    await screen.locator("canvas").evaluateAll((plots) => {
      window.previousPlots = plots;
    });
  };
  const released = async () => {
    const sizes = await page.evaluate(() => {
      const remaining = window.previousPlots
        .filter((plot) => plot.isConnected || plot.width || plot.height)
        .map((plot) => [plot.className, plot.width, plot.height]);
      delete window.previousPlots;
      return remaining;
    });
    assert.deepEqual(sizes, [], "a hidden scope must let go of its drawing buffer");
  };
  const checkTransition = async (controls) => {
    const durations = await controls.evaluateAll((nodes) =>
      nodes.map((node) => getComputedStyle(node).transitionDuration),
    );
    assert.ok(durations.length && durations.every((d) => d === "0s"), durations.join(", "));
  };
  await select(page);
  for (let i = 0; i < 3; i++) {
    await tabKey("EQ");
    await checkTransition(screen.locator(".screen-tab"));
    await remember(1);
    await key("METERS");
    await released();
    await tabKey("Channels");
    await remember(3);
    await tabKey("RTA");
    await released();
    await remember(1);
    await key("Open audio diagnostics");
    await released();
    await tabKey("Labels");
    await checkTransition(screen.locator(".label-editor input"));
    await right(button(page, "Channel 1 actions"));
    await menuItem(page, /Choose icon/).click();
    const editor = page.getByRole("dialog");
    await editor.waitFor();
    await checkTransition(editor.locator(".label-editor input"));
    const animations = await page
      .locator(".label-backdrop, .label-backdrop .modal__container")
      .evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).animationName));
    assert.deepEqual(animations, ["none", "none"]);
    await page.keyboard.press("Escape");
    await editor.waitFor({ state: "detached" });
    await key("Expand bank to 16 faders");
    await key("Return to console");
    await key("HOME");
    await tabKey("HOME");
    assert.equal(await page.locator('[role="menu"], [role="dialog"]').count(), 0);
  }
}

exercise(checkScreenLifetime, [
  [1200, 760],
  [1920, 1080],
]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
