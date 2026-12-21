// Optional WebKit interaction checks. Only the simulated Tauri bridge receives commands.
const assert = require("node:assert/strict");
const { webkit } = require("playwright");
const { simulateMixer } = require("./bench-meters.cjs");

async function exercise(page, url) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.addInitScript(simulateMixer, 32);
  await page.addInitScript(() => {
    // Wrap the fixture on DOM load, after all init scripts and before the app mounts.
    document.addEventListener(
      "readystatechange",
      () => {
        const bridge = window.__TAURI_INTERNALS__;
        const invoke = bridge.invoke;
        window.edits = [];
        let tick = 0;
        bridge.invoke = async (cmd, args) => {
          if (cmd.startsWith("set_") || cmd.startsWith("start_")) window.edits.push([cmd, args]);
          if (cmd === "list_profiles" || cmd === "list_recording_sessions") return [];
          const result = await invoke(cmd, args);
          if (cmd === "get_engine_state") {
            for (const strip of [...result.channels, ...result.buses]) {
              strip.eq_bands[0].band_type = "HighPass";
              strip.eq_bands[5].band_type = "LowPass";
              for (const prefix of ["compressor", "expander"]) {
                for (const [name, value] of Object.entries({
                  enabled: true,
                  ratio: 2,
                  attack_ms: 5,
                  release_ms: 150,
                  sidechain_hpf_hz: 80,
                  detector_mode: "Peak",
                }))
                  strip[prefix + "_" + name] = value;
              }
              Object.assign(strip, {
                compressor_makeup_db: 0,
                compressor_knee_db: 6,
                expander_hold_ms: 40,
                expander_range_db: 32,
              });
            }
          }
          if (cmd === "get_audio_io_state")
            Object.assign(result, {
              selected_input_device_id: "1",
              selected_output_device_id: "2",
              selected_monitor_device_id: null,
              input_error: null,
              output_error: null,
              monitor_error: null,
              output_sample_rate: 48000,
              monitor_sample_rate: null,
              input_dropped_frames: 0,
              input_partial_samples: 0,
              input_stream_errors: 0,
              monitor_dropped_frames: 0,
              monitor_underflow_frames: 0,
            });
          if (cmd === "get_signal_snapshot") {
            tick++;
            result.rta = {
              target: { kind: "channel", index: 0 },
              bins: Array.from({ length: 48 }, (_, i) => -38 + 12 * Math.sin(tick / 3 + i)),
            };
          }
          return result;
        };
      },
      { once: true },
    );
  });
  await page.goto(url);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const tab = (name) => page.getByRole("tab", { name, exact: true }).click();
  const clear = () => page.evaluate(() => window.edits.splice(0));
  const expectCommand = async (cmd) => {
    await page.waitForFunction((name) => window.edits.some(([k]) => k === name), cmd);
    return page.evaluate((name) => window.edits.filter(([k]) => k === name).at(-1)[1], cmd);
  };
  await page
    .getByText(/^select$/i)
    .first()
    .click();
  await tab("EQ");
  await expectCommand("set_rta_target");
  await clear();
  const dot = page.locator(".eq-point").nth(2);
  await dot.click();
  assert.deepEqual(await clear(), [], "Selecting a band should not change the mix");
  const box = await dot.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 45, y - 40, { steps: 8 });
  await page.mouse.up();
  assert.ok((await expectCommand("set_channel_eq_band_gain_db")).gainDb > 0);
  assert.ok((await expectCommand("set_channel_eq_band_frequency_hz")).frequencyHz > 800);
  await clear();
  const freq = page.locator(".inspector button.numeric-readout").first();
  const entry = page.locator(".inspector input.numeric-readout");
  await freq.click();
  await entry.fill("-50");
  await entry.press("Enter");
  assert.equal(await entry.getAttribute("aria-invalid"), "true");
  await entry.press("Escape");
  assert.deepEqual(await clear(), []);
  await freq.click();
  await entry.fill("440");
  await entry.press("Enter");
  assert.equal((await expectCommand("set_channel_eq_band_frequency_hz")).frequencyHz, 440);
  await clear();
  const spectrum = page.locator(".eq-spectrum");
  const before = await spectrum.evaluate((c) => c.toDataURL());
  await page.waitForFunction(
    (first) => document.querySelector(".eq-spectrum").toDataURL() !== first,
    before,
  );
  await page.locator(".analyzer-key").click();
  assert.equal((await expectCommand("set_rta_target")).kind, "none");
  assert.equal(await spectrum.count(), 0);
  for (const [name, processor] of [
    ["DYNAMICS", "compressor"],
    ["GATE", "expander"],
  ]) {
    await tab(name);
    await page.locator(".processor-head [role=switch]").click();
    await expectCommand("set_channel_" + processor + "_enabled");
    await page.locator(".threshold-handle").press("ArrowRight");
    await expectCommand("set_channel_" + processor + "_threshold_db");
  }
  await clear();
  assert.equal(await button("Open Mix").count(), 0);
  assert.equal(await button("Open Outputs").count(), 0);
  await button("HOME").click();
  await page.getByRole("tab", { name: "HOME", selected: true, exact: true }).waitFor();
  for (const name of ["Profiles", "Recorder"]) {
    const key = button("Open " + name);
    await key.click();
    assert.equal(await key.getAttribute("aria-current"), "page");
  }
  await button("Open audio diagnostics").click();
  await page.locator(".audio-check").waitFor();
  assert.deepEqual(
    (await clear()).filter(([k]) => k !== "set_rta_target"),
    [],
    "Navigation must not change audio",
  );
  await button("HOME").click();
  await page
    .locator("button")
    .filter({ hasText: /BUS1-8/ })
    .first()
    .click();
  await page
    .getByText(/^select$/i)
    .first()
    .click();
  await tab("EQ");
  await dot.press("ArrowUp");
  await expectCommand("set_bus_eq_band_gain_db");
  await button("Notch").click();
  await expectCommand("set_bus_eq_band_type");
  assert.equal(await page.locator(".inspector .numeric-readout").count(), 2);
  assert.deepEqual(errors, []);
}
async function main() {
  const { preview } = await import("vite");
  const browser = await webkit.launch();
  try {
    const server = await preview({ preview: { host: "127.0.0.1", port: 0, strictPort: false } });
    try {
      for (const [width, height] of [
        [1200, 760],
        [1920, 1080],
      ]) {
        const page = await browser.newPage({ viewport: { width, height } });
        await exercise(page, server.resolvedUrls.local[0]);
        await page.close();
        console.log("Console interactions passed", width, height);
      }
    } finally {
      await server.close();
    }
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
