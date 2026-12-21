// Optional self-contained WebKit interactions, using the simulated mixer only.
const assert = require("node:assert/strict");
const { webkit } = require("playwright");
const { simulateMixer } = require("./bench-meters.cjs");

async function exerciseDiagnostics(page, url) {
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
        let sequence = 0;
        window.pathWrites = [];
        window.paths = {
          selected_input_device_id: "usb",
          selected_output_device_id: "jack",
          selected_monitor_device_id: "phones",
          input_error: null,
          output_error: null,
          monitor_error: null,
          input_dropped_frames: 1024000,
          input_partial_samples: 0,
          input_overloads: 0,
          input_stream_errors: 0,
          input_underruns: 0,
          input_buffered_frames: 1024,
          input_target_frames: 1024,
          input_primed: true,
          output_overloads: 0,
          output_stream_errors: 0,
          output_sample_rate: 48000,
          monitor_status: "running",
          monitor_sample_rate: 44100,
          monitor_channels: 1,
          monitor_buffered_frames: 576,
          monitor_target_frames: 576,
          monitor_primed: true,
          monitor_resampling_active: true,
          monitor_overloads: 0,
          monitor_stream_errors: 0,
          monitor_dropped_frames: 0,
          monitor_underflow_frames: 4,
        };
        bridge.invoke = async (cmd, args) => {
          if (
            /^(set|clear|start|stop)_/.test(cmd) &&
            !["set_rta_target", "set_meter_view"].includes(cmd)
          )
            window.pathWrites.push(cmd);
          if (cmd === "list_input_devices") return [{ id: "usb", name: "X-USB" }];
          if (cmd === "list_output_devices")
            return [
              { id: "jack", name: "External Headphones" },
              { id: "phones", name: "USB Headset" },
            ];
          const result = await invoke(cmd, args);
          if (cmd === "get_audio_io_state") {
            if (window.statusUnavailable) throw new Error("Status unavailable");
            Object.assign(result, window.paths, { snapshot_sequence: ++sequence });
            window.lastUnderruns = result.monitor_underflow_frames;
          }
          return result;
        };
      },
      { once: true },
    );
  });
  await page.goto(url);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const menuItem = (name) => page.getByRole("menuitem", { name, exact: true });
  const poll = (changes = {}) =>
    page.evaluate((update) => {
      Object.assign(window.paths, update);
      document.dispatchEvent(new Event("visibilitychange"));
    }, changes);
  const counter = (key) => page.locator('[data-counter="' + key + '"]');
  const link = button("Open audio diagnostics");
  await link.click({ button: "right" });
  await menuItem("Audio diagnostics").click();
  await page.locator(".audio-check").waitFor();
  const priorSize = await page.locator(".diagnostic-counts").boundingBox();
  assert.match(await counter("input_dropped_frames").innerText(), /^1.024.000$/);
  assert.equal(await counter("monitor_underflow_frames").innerText(), "4");
  assert.equal(await link.getAttribute("data-warning"), "false");
  assert.match(await button("Configure Monitor").innerText(), /12\.0 ms/);
  assert.match(await button("Configure Program").innerText(), /None added/);
  assert.match(await button("Configure Program").innerText(), /Stereo/);
  assert.match(await button("Configure Monitor").innerText(), /Mono sum/);

  // Mark must include activity after the most recent poll, with no audio write.
  await page.evaluate(() => {
    window.paths.input_dropped_frames += 7;
  });
  await button("Mark now").click();
  await page.getByRole("table", { name: "Since mark" }).waitFor();
  assert.equal(await counter("input_dropped_frames").innerText(), "0");
  await button("Session").click();
  assert.match(await counter("input_dropped_frames").innerText(), /^1.024.007$/);
  await page.getByRole("button", { name: /^Since [0-9]/ }).click();
  await button("HOME").click();
  await poll({ monitor_underflow_frames: 5 });
  await page.locator('.sample-rate-link[data-warning="true"]').waitFor();
  await link.click();
  await page.getByRole("table", { name: "Since mark" }).waitFor();
  assert.equal(await counter("monitor_underflow_frames").innerText(), "1");
  assert.equal(await counter("output_stream_errors").innerText(), "0");
  assert.deepEqual(await page.locator(".diagnostic-counts").boundingBox(), priorSize);

  // The report is static while selected. Explicitly exercise denied clipboard
  // access as well as a supported clipboard, without touching the host.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        async writeText(value) {
          if (!window.allowCopy) throw new Error("No clipboard");
          window.testReport = value;
        },
      },
    });
  });
  await button("Soundcheck report").click();
  const report = page.getByRole("textbox", { name: "Soundcheck report" });
  const before = await report.inputValue();
  assert.match(before, /underruns · 5 session · 1 since mark/);
  assert.match(before, /Mono sum/);
  assert.ok(
    await report.evaluate((e) => e.clientHeight >= 90 && e.scrollWidth <= e.clientWidth + 1),
  );
  await button("Copy report").click();
  await page.getByText("Press ⌘C").waitFor();
  assert.ok(
    await report.evaluate((e) => e.selectionStart === 0 && e.selectionEnd === e.value.length),
  );
  await poll({ monitor_underflow_frames: 8 });
  await page.waitForFunction(() => window.lastUnderruns === 8);
  assert.equal(await report.inputValue(), before);
  await page.evaluate(() => {
    window.allowCopy = true;
  });
  await button("Copy report").click();
  await page.getByText("Copied", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.testReport), before);
  await button("Refresh snapshot").click();
  assert.match(await report.inputValue(), /underruns · 8 session · 4 since mark/);
  await page.keyboard.press("Escape");
  assert.ok(await button("Soundcheck report").evaluate((e) => e === document.activeElement));
  await button("Configure Monitor").press("Shift+F10");
  await page.getByRole("menu", { name: "Monitor diagnostics" }).waitFor();
  await menuItem("Event history").click();
  await page.getByText("+1 underrun", { exact: true }).waitFor();
  await button("Back to diagnostics").click();
  await button("Reading diagnostics").click();
  await page.getByText("Rate and buffer", { exact: true }).waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".diagnostic-counts").waitFor();

  await poll({ output_overloads: 1 });
  await page
    .locator(".diagnostic-hint")
    .getByText(/^Device overload/)
    .waitFor();
  assert.equal(await counter("output_overloads").innerText(), "1");
  assert.equal(await counter("output_stream_errors").innerText(), "0");
  assert.deepEqual(await page.locator(".diagnostic-counts").boundingBox(), priorSize);

  // Layout stays fixed, including when every counter is large.
  await poll({
    input_dropped_frames: 12000000,
    input_underruns: 99200000,
    output_overloads: 11000000,
    output_channels: 32,
    input_overloads: 40520000,
    monitor_overloads: 55420000,
    output_stream_errors: 18200000,
    monitor_underflow_frames: 50000000,
  });
  await page.locator('[data-counter="output_stream_errors"][data-warning="true"]').waitFor();
  assert.deepEqual(await page.locator(".diagnostic-counts").boundingBox(), priorSize);
  assert.deepEqual(
    await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          ".audio-check,.diagnostic-counts td,.diagnostic-counts th,.diagnostic-hint,.diagnostic-device",
        ),
      ]
        .filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)
        .map((e) => [e.className, e.innerText, e.clientWidth, e.scrollWidth]),
    ),
    [],
  );
  assert.match(await button("Configure Program").innerText(), /L\/R · 1–2/);
  await button("Configure Program").click();
  await page.getByRole("tab", { name: "Output", selected: true }).waitFor();
  await page.getByText("Mono sum · L + R", { exact: true }).waitFor();
  await page.getByText("L/R · 1–2 of 32", { exact: true }).waitFor();
  await link.click();
  await button("Configure Input").click();
  await page.getByRole("tab", { name: "Input", selected: true }).waitFor();
  await link.click();

  // A failed poll invalidates the visible health claim and preserves the mark.
  await page.evaluate(() => {
    window.statusUnavailable = true;
  });
  await poll();
  await button("Audio status unavailable · Retry").waitFor();
  await page.evaluate(() => {
    window.statusUnavailable = false;
  });
  await button("Audio status unavailable · Retry").click();
  await page.getByRole("table", { name: "Since mark" }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.pathWrites), []);
  assert.deepEqual(errors, []);
}

async function main() {
  const { preview } = await import("vite");
  const server = process.argv.includes("--dev")
    ? null
    : await preview({ preview: { host: "127.0.0.1", port: 0, strictPort: false } });
  const browser = await webkit.launch();
  try {
    for (const [width, height] of [
      [1200, 760],
      [1920, 1080],
    ]) {
      const page = await browser.newPage({ viewport: { width, height } });
      await exerciseDiagnostics(page, server?.resolvedUrls.local[0] ?? "http://127.0.0.1:1420/");
      console.log("Audio diagnostics passed", width, height);
      await page.close();
    }
  } finally {
    await browser.close();
    await server?.close();
  }
}

module.exports = { exerciseDiagnostics };
if (require.main === module)
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
