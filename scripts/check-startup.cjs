// Simulate a missing Vite module and macOS appearance changes in production WebKit.
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const { parse } = require("acorn");
const { webkit } = require("playwright");
const { simulateMixer } = require("./bench-meters.cjs");

const action = (root, name) => root.getByRole("button", { name, exact: true }).first();
async function checkColors(page) {
  const channel = page.locator(".strip-row .fader-strip").first();
  const key = (name) => action(channel, name);
  await key("Select").click();
  await key("Solo").click();
  await key("Mute").click();
  await action(page, "SETUP").click();
  await page.getByRole("tab", { name: "Labels", exact: true }).click();
  await action(page.locator(".label-editor"), "Color").click();
  await page.mouse.move(0, 0);

  const styles = async (colorScheme) => {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(270);
    return page.evaluate(() => {
      const color = (el) => {
        const style = getComputedStyle(el);
        return [style.color, style.backgroundColor, style.borderColor, style.webkitTextFillColor];
      };
      const palette = Array.from(
        document.querySelectorAll(".label-colors button>span"),
        (el) => color(el)[1],
      );
      const ink = [
        "html",
        "body",
        ".strip-scribble",
        ".numeric-readout",
        ".console-screen",
        ".label-name input",
        ".label-tabs [aria-pressed=true]",
        ".label-tabs [aria-pressed=false]",
        ".inspector",
      ].map((selector) => [selector, ...color(document.querySelector(selector))]);
      const keys = Array.from(
        document.querySelectorAll(
          ".strip-row .fader-strip:first-child .hardware-key[aria-pressed=true]>span:last-child",
        ),
        color,
      );
      return { scheme: getComputedStyle(document.documentElement).colorScheme, palette, ink, keys };
    });
  };
  const light = await styles("light");
  const dark = await styles("dark");
  assert.deepEqual(dark, light, "System appearance must not recolor a live desk");
  assert.equal(dark.scheme, "dark");
  assert.equal(new Set(dark.palette).size, 24);
  assert.equal(dark.keys.length, 3);
  const luminance = (rgb) =>
    rgb
      .match(/\d+/g)
      .slice(0, 3)
      .map((n) => {
        const v = Number(n) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      })
      .reduce((total, v, i) => total + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const [fg, bg, , fill] of dark.keys) {
    assert.equal(fill, fg);
    assert.ok(
      (luminance(bg) + 0.05) / (luminance(fg) + 0.05) >= 4.5,
      "Key contrast: " + fg + " on " + bg,
    );
  }
  assert.ok(luminance(dark.ink[0][2]) < 0.06);
}

async function checkStalledRead(page, url) {
  let loads = 0;
  await page.addInitScript(simulateMixer, 32);
  await page.addInitScript(() => {
    // Simulate an old/broken UI preference and one lost RPC response.
    if (!sessionStorage.getItem("held_once")) {
      sessionStorage.setItem("held_once", "yes");
      localStorage.setItem(
        "mxyzptlk-selection",
        JSON.stringify({ version: 1, state: { selectedTarget: null, setSelectedTarget: true } }),
      );
      localStorage.setItem(
        "mxyzptlk-fader-bank",
        JSON.stringify({ version: 1, state: { bankLayer: "bad", setBankLayer: null } }),
      );
      document.addEventListener(
        "readystatechange",
        () => {
          const bridge = window.__TAURI_INTERNALS__;
          const invoke = bridge.invoke;
          bridge.invoke = (cmd, args) =>
            cmd === "get_linking_snapshot" ? new Promise(() => {}) : invoke(cmd, args);
        },
        { once: true },
      );
    }
  });
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) loads++;
  });
  await page.goto(url);
  await page.getByText("Loading mixer controls…").waitFor();
  const reload = action(page, "Reload interface");
  await reload.waitFor({ timeout: 15000 });
  assert.equal(await page.getByRole("progressbar").getAttribute("aria-valuenow"), "4");
  assert.match(await page.locator("#start-details").inputValue(), /Stage · Reading pairs/);
  assert.equal(loads, 1, "Never loop when a core read is stalled");
  assert.equal(await page.locator(".mixer-workspace").count(), 0);
  await reload.click();
  await page.locator(".mixer-workspace").waitFor();
  assert.equal(loads, 2);
  await action(page, "Channels 25-32").click();
  await action(page.locator(".strip-row .fader-strip").last(), "Select").click();
  await page.reload();
  await page.locator(".mixer-workspace").waitFor();
  assert.equal(
    await page.locator(".strip-row .fader-strip").first().getAttribute("data-strip-index"),
    "24",
  );
  assert.match(await page.locator(".inspector-heading").innerText(), /CH 32/);
  console.log("Stalled read, invalid preferences, explicit reload and bank restoration passed.");
}

async function main() {
  // A dependency with e.g. a class static block can prevent older WebKit
  // from parsing the entire app. Check the actual emitted JS before boot.
  const assets = join(__dirname, "../dist/assets");
  const modules = readdirSync(assets).filter((file) => file.endsWith(".js"));
  assert.equal(modules.length, 1, "Startup must not need additional module fetches");
  parse(readFileSync(join(assets, modules[0]), "utf8"), { ecmaVersion: 2020, sourceType: "module" });
  const { preview } = await import("vite");
  const browser = await webkit.launch();
  let server;
  try {
    server = await preview({ preview: { host: "127.0.0.1", port: 0, strictPort: false } });
    const page = await browser.newPage({
      viewport: { width: 1200, height: 760 },
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(10000);
    await page.addInitScript(simulateMixer, 32);
    await page.addInitScript(() => {
      delete Object.hasOwn;
    });
    let failed = false,
      requests = 0;
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== new URL(server.resolvedUrls.local[0]).origin) return route.abort();
      if (route.request().isNavigationRequest()) requests++;
      if (!failed && /\/assets\/index-[\w-]+\.js$/.test(url.pathname)) {
        failed = true;
        return route.abort();
      }
      return route.continue();
    });
    await page.goto(server.resolvedUrls.local[0]);
    assert.ok(failed, "The broken index module was not intercepted");
    const recover = action(page, "Reload interface");
    await recover.waitFor();
    assert.equal(await page.locator("#mixer-start").getAttribute("data-tauri-drag-region"), "deep");
    assert.ok(await page.locator("#mixer-start img").evaluate((el) => el.naturalWidth > 0));
    assert.match(await page.locator("#start-details").inputValue(), /Interface module failed to load/);
    await page.evaluate(() => { document.execCommand = () => false; });
    await action(page, "Copy details").click();
    await action(page, "Press ⌘C").waitFor();
    const report = page.locator("#start-details");
    await report.waitFor();
    assert.ok(await report.evaluate((el) => el.selectionEnd === el.value.length));
    await page.evaluate(() => { document.execCommand = () => true; });
    await action(page, "Press ⌘C").click();
    await action(page, "Copied").waitFor();
    assert.equal(requests, 1);
    assert.equal(await page.locator(".mixer-workspace").count(), 0);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await recover.click();
    await page.locator(".mixer-workspace").waitFor();
    assert.equal(requests, 2);
    assert.equal(await page.locator("#mixer-start").count(), 0);
    assert.equal(await page.locator('script[src*="react-scan"]').count(), 0);
    await checkColors(page);
    await page.close();

    // A module can arrive intact but throw before React mounts, for example
    // when a dependency uses a WebKit API absent on the destination Mac.
    const broken = await browser.newPage();
    broken.setDefaultTimeout(5000);
    await broken.route("**/assets/*.js", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: 'throw new TypeError("private profile data /Users/operator/config");',
      }),
    );
    await broken.goto(server.resolvedUrls.local[0]);
    await action(broken, "Copy details").waitFor();
    const details = await broken.locator("#start-details").inputValue();
    assert.match(details, /TypeError/);
    assert.doesNotMatch(details, /private profile|operator|config/);
    await broken.close();
    const stalled = await browser.newPage({ viewport: { width: 1200, height: 760 } });
    stalled.setDefaultTimeout(10000);
    stalled.on("pageerror", (e) => errors.push(e.message));
    await checkStalledRead(stalled, server.resolvedUrls.local[0]);
    await stalled.close();
    assert.deepEqual(errors, []);
    console.log(
      "Missing module recovery, light/dark appearance, 24 swatches and key contrast passed.",
    );
  } finally {
    await server?.close();
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
