// Optional WebKit checks for long names and keyboard operation. No Tauri or audio access.
const assert = require("node:assert/strict");
const { webkit } = require("playwright");
const { simulateMixer } = require("./bench-meters.cjs");

function installLongNames() {
  document.addEventListener(
    "readystatechange",
    () => {
      const bridge = window.__TAURI_INTERNALS__;
      const invoke = bridge.invoke;
      window.edits = [];
      bridge.invoke = async (cmd, args) => {
        if (
          /^(set_|apply_|prepare_)/.test(cmd) &&
          !["set_rta_target", "set_meter_view"].includes(cmd)
        )
          window.edits.push([cmd, args]);
        const result = await invoke(cmd, args);
        if (cmd === "get_routing_snapshot") {
          result.channel_routes.forEach((route, index) => {
            route.name = index === 0 ? "W".repeat(24) : "Worship vocalist " + (index + 1);
            for (const send of route.sends) Object.assign(send, { enabled: true, level: 0.0017 });
          });
          result.buses.forEach((bus, index) => {
            bus.name = index === 0 ? "M".repeat(24) : "Headphone monitor " + (index + 1);
          });
        }
        return result;
      };
    },
    { once: true },
  );
}

const sizes = [
  [1200, 760],
  [1341, 760],
  [1440, 860],
  [1920, 1080],
];
const press = (root, name) => root.getByRole("button", { name, exact: true }).click();

async function checkBounds(page, root, selector) {
  const issues = await root.evaluate((container, selector) => {
    const outside = [];
    const bounds = container.getBoundingClientRect();
    const controls = container.querySelectorAll(selector);
    if (!controls.length) throw new Error("No controls matching " + selector);
    for (const control of controls) {
      const r = control.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (
        r.left < bounds.left - 1 ||
        r.right > bounds.right + 1 ||
        r.top < bounds.top - 1 ||
        r.bottom > bounds.bottom + 1
      )
        outside.push(control.getAttribute("aria-label") || control.textContent);
    }
    return outside;
  }, selector);
  assert.deepEqual(issues, [], "Out of bounds at " + page.viewportSize().width);
}

async function exercise(page, url) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(6500);
  await page.addInitScript(simulateMixer, 32);
  await page.addInitScript(installLongNames);
  await page.goto(url);
  const screen = page.locator(".console-screen");
  const menu = page.getByRole("menu");
  const routing = screen.locator(".routing-matrix");
  const inspector = page.locator(".inspector");
  const slots = screen.locator(".send-strips");
  const sends = slots.locator(".send-strip");
  const tab = (name) => screen.getByRole("tab", { name, exact: true }).click();
  const resize = (width, height) => page.setViewportSize({ width, height });
  const keyboardMenu = async (control, title) => {
    await control.focus();
    await page.keyboard.press("Shift+F10");
    await menu.waitFor();
    assert.match(await menu.getAttribute("aria-label"), title);
    await page.keyboard.press("Escape");
    assert.equal(
      await control.evaluate((e) => document.activeElement === e),
      true,
      "Restore focus",
    );
  };

  await press(page, "ROUTING");
  await tab("Input patch");
  await screen.getByRole("button", { name: "Input 5", exact: true }).press("Enter");
  for (const method of ["Escape", "Back to patch"]) {
    await screen.getByRole("button", { name: "Review 1" }).press("Enter");
    await screen.getByText("Review input patch", { exact: true }).waitFor();
    if (method === "Escape") await page.keyboard.press("Escape");
    else await screen.getByRole("button", { name: method }).press("Enter");
    await page.waitForFunction(() => document.activeElement?.textContent.trim() === "Review 1");
  }
  await press(screen, "Discard");
  await tab("Bus taps");
  await routing.waitFor();
  for (const [width, height] of sizes) {
    await resize(width, height);
    await checkBounds(page, routing, "button, .tap-destination, .select__trigger");
  }
  await resize(...sizes[0]);
  await keyboardMenu(routing.getByRole("button", { name: "Channel → LR" }), /^CH 1 /);
  await press(routing, "9–16");
  const last = routing.getByRole("group", { name: /^Bus 16 ·/ });
  await keyboardMenu(last.getByRole("button", { name: /to Main LR/ }), /^BUS 16 /);
  await keyboardMenu(last.getByRole("button", { name: "Pre EQ" }), /^CH 1 .*→ BUS 16 /);
  await last.locator(".tap-destination").press("Enter");
  await slots.waitFor();

  const checkSends = async (first, last) => {
    assert.equal(
      await sends.first().locator(".send-destination").getAttribute("data-slot-label"),
      first,
    );
    assert.equal(
      await sends.last().locator(".send-destination").getAttribute("data-slot-label"),
      last,
    );
    for (const [width, height] of sizes) {
      await resize(width, height);
      await checkBounds(page, screen, ".send-strip button, .mixer-fader-tooltip");
      const field = inspector.locator(".select").first();
      await checkBounds(page, field.locator(".."), ".select__trigger");
    }
    await resize(...sizes[0]);
  };
  await checkSends("Bus 9", "Bus 16");
  assert.match(await inspector.locator(".select__value").first().textContent(), /^Bus 16 ·/);
  await press(screen, "1–8");
  await checkSends("Bus 1", "Bus 8");
  await keyboardMenu(sends.first().locator('input[type="range"]'), /^CH 1 .*→ BUS 1 /);
  await sends
    .last()
    .getByRole("button", { name: /^Mute send/ })
    .click({ modifiers: ["Control"] });
  assert.match(await menu.getAttribute("aria-label"), /^CH 1 .*→ BUS 8 /);
  await menu.getByRole("menuitem", { name: "Open bus 8" }).click();
  await tab("SENDS");
  await press(screen, "25–32");
  await checkSends("CH 25", "CH 32");
  await keyboardMenu(sends.last().locator(".send-destination"), /^CH 32 .*→ BUS 8 /);
  assert.deepEqual(
    await page.evaluate(() => window.edits),
    [],
    "Inspecting a send must not change audio",
  );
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
    console.log("Long name, send, routing and keyboard checks passed at four window sizes.");
  } finally {
    await server?.close();
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
