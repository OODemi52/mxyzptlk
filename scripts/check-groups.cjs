// Optional WebKit checks. This simulated Tauri bridge has no access to live audio.
const assert = require("node:assert/strict");
const { webkit } = require("playwright");
const { simulateMixer } = require("./bench-meters.cjs");

function installGroups() {
  document.addEventListener(
    "readystatechange",
    () => {
      const bridge = window.__TAURI_INTERNALS__;
      const invoke = bridge.invoke;
      window.edits = [];
      bridge.invoke = async (cmd, args) => {
        if (cmd.startsWith("set_mute_group_")) window.edits.push([cmd, args]);
        const result = await invoke(cmd, args);
        if (cmd === "get_mute_groups_snapshot") {
          const group = result.groups[4];
          group.name = "Worship band & musicians";
          group.active = true;
          group.channels[1] = group.channels[17] = group.buses[6] = true;
        }
        if (cmd === "get_routing_snapshot") {
          result.channel_routes[17].name = "Keys L";
          result.buses[6].name = "Drum mix";
        }
        return result;
      };
    },
    { once: true },
  );
}

async function exercise(page, url) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5500);
  await page.addInitScript(simulateMixer, 32);
  await page.addInitScript(installGroups);
  await page.goto(url);
  const menu = page.getByRole("menu");
  const dock = page.locator(".mute-dock button");
  const group = page.locator(".group-select button");
  const editor = page.locator(".group-editor");
  const name = page.locator("#mute-group-name");
  const channel = editor.getByRole("button", { name: "Channel 18", exact: true });
  const bus = editor.getByRole("button", { name: "Bus 7", exact: true });
  const choose = (label) => menu.getByRole("menuitem", { name: label }).click();
  const right = (locator) => locator.click({ button: "right" });
  const edits = () => page.evaluate(() => window.edits.splice(0));
  const focused = (element) => element.evaluate((e) => document.activeElement === e);

  const reason = page.locator(".strip-row .strip-group-flag");
  assert.equal(await reason.innerText(), "G5");
  assert.match(await reason.getAttribute("title"), /Muted by Worship band/);
  await right(reason);
  await menu.getByText("Active · 2 channels · 1 bus").waitFor();
  await page.keyboard.press("Escape");
  await reason.click();
  assert.equal(await name.inputValue(), "Worship band & musicians");
  await page.getByRole("button", { name: "MUTE GRP", exact: true }).click();
  assert.deepEqual(await edits(), [], "Identifying a group mute must preserve all mutes");
  await right(dock.nth(4));
  await menu.getByText("Active · 2 channels · 1 bus").waitFor();
  await menu.getByText(/Worship band/).waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await dock.nth(4).getAttribute("aria-pressed"), "true");
  assert.equal(await editor.count(), 0);
  await dock.nth(4).click({ modifiers: ["Control"] });
  await menu.getByText(/Worship band/).waitFor();
  await page.keyboard.press("Escape");
  await dock.nth(4).press("Shift+F10");
  await choose("Inspect group");
  await group.nth(4).waitFor();
  assert.equal(await name.inputValue(), "Worship band & musicians");
  assert.equal(await channel.getAttribute("aria-pressed"), "true");
  assert.equal(await bus.getAttribute("aria-pressed"), "true");
  for (const [width, height] of [
    [1200, 760],
    [1341, 760],
    [1440, 860],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    const layout = await editor.evaluate((e) => ({
      clipped: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1,
      members: e.querySelectorAll(".membership button").length,
    }));
    assert.deepEqual(layout, { clipped: false, members: 48 }, "Group editor at " + width);
  }

  // A group switch invalidates an open member menu even when its DOM node is reused.
  await right(channel);
  await menu.getByText(/Keys L/).waitFor();
  await menu.getByText(/musicians · Assigned/).waitFor();
  await group.nth(2).evaluate((e) => e.click());
  await choose("Inspect channel");
  assert.equal(await name.inputValue(), "Group 3");

  await right(group.nth(4));
  await choose("Rename group…");
  await page.waitForFunction(() => document.activeElement?.id === "mute-group-name");
  assert.deepEqual(await name.evaluate((e) => [e.selectionStart, e.selectionEnd]), [0, 24]);
  assert.deepEqual(
    await edits(),
    [],
    "Inspect, rename focus, and dismissal must leave all mutes alone",
  );
  await name.fill("Bgv Team");
  await name.press("Enter");
  await page.waitForFunction(() => window.edits.length > 0);
  assert.deepEqual(await edits(), [["set_mute_group_name", { groupIndex: 4, name: "Bgv Team" }]]);
  assert.equal((await dock.nth(4).innerText()).trim(), "Bgv Team");

  await right(dock.nth(4));
  await menu.getByText(/Bgv Team/).waitFor();
  // Simulate a competing edit to the same group while its menu is open.
  await name.evaluate((e) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
    setter.call(e, "Drums");
    e.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.waitForFunction(() => window.edits.length > 0);
  await choose("Rename group…");
  await page.evaluate(() => new Promise(requestAnimationFrame));
  assert.equal(await focused(name), false);
  assert.deepEqual(await edits(), [["set_mute_group_name", { groupIndex: 4, name: "Drums" }]]);

  await right(bus);
  await menu.getByText(/Drum mix/).waitFor();
  await choose("Inspect bus");
  await page
    .locator('[data-strip-kind="bus"][data-strip-index="6"] button[aria-pressed=true]')
    .first()
    .waitFor();
  await right(dock.nth(4));
  await choose("Inspect group");
  await channel.press("Shift+F10");
  await choose("Inspect channel");
  await page
    .locator('[data-strip-kind="channel"][data-strip-index="17"] button[aria-pressed=true]')
    .first()
    .waitFor();
  assert.deepEqual(await edits(), [], "Inspecting a strip must not affect membership");

  // Ordinary left-clicks still trigger exactly one intended action.
  await dock.nth(4).click();
  assert.deepEqual(await edits(), [["set_mute_group_active", { groupIndex: 4, active: false }]]);
  assert.equal(await reason.count(), 0);
  await page.getByRole("button", { name: "MUTE GRP", exact: true }).click();
  await channel.click();
  await bus.click();
  assert.deepEqual(await edits(), [
    ["set_mute_group_channel_member", { groupIndex: 4, channelIndex: 17, member: false }],
    ["set_mute_group_bus_member", { groupIndex: 4, busIndex: 6, member: false }],
  ]);
  assert.deepEqual(errors, []);
}

async function main() {
  const { preview } = await import("vite");
  const browser = await webkit.launch();
  let server;
  try {
    if (!process.argv.includes("--dev"))
      server = await preview({ preview: { host: "127.0.0.1", port: 0, strictPort: false } });
    const page = await browser.newPage({ viewport: { width: 1200, height: 760 } });
    await exercise(page, server?.resolvedUrls.local[0] ?? "http://127.0.0.1:1420");
    console.log("Mute group menu, stale action, and routing checks passed.");
  } finally {
    await server?.close();
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
