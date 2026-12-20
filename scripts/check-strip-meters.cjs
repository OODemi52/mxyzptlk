// Optional WebKit regression check with simulated audio only.
const assert = require("node:assert/strict");
const { webkit } = require("playwright");
const { simulateMixer } = require("./bench-meters.cjs");

async function exerciseStripMeters(page, url) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.addInitScript(simulateMixer, 32);
  await page.addInitScript(() => {
    document.addEventListener(
      "readystatechange",
      () => {
        const bridge = window.__TAURI_INTERNALS__;
        const invoke = bridge.invoke;
        window.stripInput = { peak: -12.1, rms: -27.3, gate: 0, comp: 0, channels: 32 };
        window.frame = 0;
        bridge.invoke = async (cmd, args) => {
          const signal = await invoke(cmd, args);
          if (cmd !== "get_signal_snapshot") return signal;
          const { peak, rms, gate, comp, channels } = window.stripInput;
          const level = { peak: 10 ** (peak / 20), rms: 10 ** (rms / 20) };
          signal.input.channels = channels;
          signal.levels.channels.fill(level);
          signal.levels.buses.fill({ peak: 0, rms: 0 });
          signal.levels.master = { left: level, right: level };
          signal.expander.channels.fill(gate);
          signal.compressor.channels.fill(comp);
          signal.compressor.buses.fill(-2);
          window.frame++;
          return signal;
        };
      },
      { once: true },
    );
  });
  await page.goto(url);
  await page.getByRole("button", { name: "METERS", exact: true }).first().click();
  const input = async (changes) => {
    const next = await page.evaluate((changes) => {
      Object.assign(window.stripInput, changes);
      return window.frame + 2;
    }, changes);
    await page.waitForFunction((min) => window.frame >= min, next);
  };
  const strip = page.locator('.strip-row [data-strip-kind="channel"]').first();
  const lamps = strip.locator(".strip-lamps");
  const pattern = (lane) =>
    lane.evaluate((el) =>
      Array.from(el.children, (row) =>
        row.firstElementChild.hasAttribute("data-glow") ? "1" : "0",
      ).join(""),
    );
  const peakIndex = () =>
    page.evaluate(() => {
      const rows = document.querySelectorAll(".master-bridge .bg-transparent.p-0")[0].children;
      return Array.from(rows).findIndex(
        (row) => row.hasAttribute("data-peak") && row.style.outline,
      );
    });

  await lamps.waitFor();
  await input({});
  assert.equal(await pattern(lamps), "01110000");
  await input({ peak: -11.9 });
  assert.equal(await pattern(lamps), "01111000");

  // RMS continues to update inside a single lamp band. Leaving the meter
  // or unpatching the input must close the readout.
  await lamps.hover();
  await page.getByText("-27.3 dBFS", { exact: true }).first().waitFor();
  await input({ rms: -23.4 });
  const tooltip = page.getByText("-23.4 dBFS", { exact: true }).first();
  await tooltip.waitFor();
  await input({ channels: 0 });
  await tooltip.waitFor({ state: "hidden" });
  assert.equal(await pattern(lamps), "00000000");
  await page.mouse.move(2, 2);
  await input({ channels: 32, peak: -1.5, gate: -0.1, comp: -2 });
  assert.equal(await pattern(lamps), "11111111");
  assert.equal(await peakIndex(), 39);
  await input({ peak: -30, rms: -40 });
  assert.equal(await peakIndex(), 39, "hold the peak during a brief dip");
  await page.waitForTimeout(900);
  assert.ok((await peakIndex()) < 39, "held peak decays");

  await strip.getByRole("button", { name: "Mute", exact: true }).click();
  assert.equal(await pattern(lamps), "00000000");
  assert.equal(
    await lamps
      .locator("> div > div")
      .first()
      .evaluate((el) => el.style.backgroundColor),
    "rgb(107, 114, 128)",
  );
  await page.getByRole("button", { name: "Expand bank to 16 faders" }).click();
  assert.equal(await page.locator(".strip-row .strip-lamps").count(), 16);
  await page.getByRole("button", { name: "Buses 1-16" }).click();
  const bus = page.locator('.strip-row [data-strip-kind="bus"] .strip-lamps').last();
  assert.equal(await pattern(bus), "00000010");
  await bus.hover();
  await page.getByText("-60.0 dBFS", { exact: true }).first().waitFor();
  assert.deepEqual(errors, []);
}

async function main() {
  const { preview } = await import("vite");
  const server = await preview({ preview: { host: "127.0.0.1", port: 0, strictPort: false } });
  const browser = await webkit.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await exerciseStripMeters(page, server.resolvedUrls.local[0]);
    console.log("Strip and Main LR meter checks passed");
  } finally {
    await browser.close();
    await server.close();
  }
}

module.exports = { exerciseStripMeters };
if (require.main === module)
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
