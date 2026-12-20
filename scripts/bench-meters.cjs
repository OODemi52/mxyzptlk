// Optional WebKit regression test. See PERFORMANCE_NOTES.md for setup.
const assert = require("node:assert/strict");
const { webkit } = require("playwright");

// Run inside a blank browser page, with no access to Tauri or audio devices.
function simulateMixer(active) {
  const list = (n, fn) => Array.from({ length: n }, (_, i) => fn(i));
  const silent = () => ({ peak: 0, rms: 0 });
  const strip = () => ({
    input_gain_db: 0,
    gain_db: 0,
    pan: 0,
    muted: false,
    solo: false,
    polarity_inverted: false,
    expander_enabled: false,
    expander_detector_mode: "Peak",
    expander_ratio: 2,
    expander_attack_ms: 5,
    expander_hold_ms: 40,
    expander_release_ms: 160,
    expander_range_db: 40,
    expander_sidechain_hpf_hz: 80,
    expander_threshold_db: -40,
    compressor_enabled: false,
    compressor_detector_mode: "Peak",
    compressor_ratio: 4,
    compressor_attack_ms: 10,
    compressor_release_ms: 120,
    compressor_knee_db: 0,
    compressor_makeup_db: 0,
    compressor_sidechain_hpf_hz: 80,
    compressor_threshold_db: -22,
    eq_bands: list(6, (i) => ({
      enabled: false,
      band_type: ["HighPass", "LowShelf", "Peak", "Peak", "HighShelf", "LowPass"][i],
      frequency_hz: [50, 120, 800, 2400, 8000, 16000][i],
      gain_db: 0,
      q: 1,
    })),
  });
  const fx = { enabled: false, return_gain_db: -18 };
  const engine = {
    configuration: { sample_rate: 48000, channel_count: 32, bus_count: 16, block_size: 256 },
    channels: list(32, strip),
    buses: list(16, strip),
    master_gain_db: 0,
    master_muted: false,
    monitor_muted: false,
    master_limiter_threshold_db: -1,
    monitor_gain_db: -14,
    solo_mode: "pfl",
    reverb: { ...fx, bus_index: 15, decay_seconds: 1.8, damping: 0.5 },
    delay: { ...fx, bus_index: 14, width: 0.75, feedback: 0.28, time_ms: 375 },
    chorus: { ...fx, bus_index: 13, width: 0.8, depth_ms: 2, rate_hz: 0.45 },
  };
  const state = {
    get_engine_state: engine,
    get_routing_snapshot: {
      channel_sources: list(32, (channel_index) => ({ kind: "input_channel", channel_index })),
      channel_routes: list(32, (i) => ({
        name: "Ch " + (i + 1),
        color: "Blue",
        icon: "Microphone",
        to_master: true,
        sends: list(16, (bus) => ({ bus, enabled: false, level: 0, tap_point: "PostFader" })),
      })),
      buses: list(16, (id) => ({
        id,
        name: "Bus " + (id + 1),
        to_master: true,
        color: "Cyan",
        icon: "Waveform",
        bus_type: "Mix",
        max_send_gain: 1,
      })),
    },
    get_linking_snapshot: { channels: Array(32).fill(false), buses: Array(16).fill(false) },
    get_mute_groups_snapshot: {
      groups: list(8, (i) => ({
        name: "Group " + (i + 1),
        active: false,
        channels: Array(32).fill(false),
        buses: Array(16).fill(false),
      })),
    },
    get_audio_io_state: {
      engine_sample_rate: 48000,
      snapshot_sequence: 0,
      selected_input_device_id: "1",
      selected_output_device_id: "2",
      selected_monitor_device_id: null,
      output_sample_rate: 48000,
      output_channels: 2,
      monitor_channels: null,
      monitor_sample_rate: null,
      input_error: null,
      output_error: null,
      monitor_error: null,
      input_retry_attempt: 0,
      output_retry_attempt: 0,
      monitor_retry_attempt: 0,
      input_generation: 1,
      output_generation: 1,
      monitor_generation: 0,
      input_last_recovered_at_epoch_ms: null,
      output_last_recovered_at_epoch_ms: null,
      monitor_last_recovered_at_epoch_ms: null,
      input_resampling_active: false,
      output_resampling_active: false,
      monitor_resampling_active: false,
      input_dropped_frames: 0,
      input_buffered_frames: 512,
      input_target_frames: 512,
      input_primed: true,
      input_overloads: 0,
      output_overloads: 0,
      monitor_overloads: 0,
      input_underruns: 0,
      input_partial_samples: 0,
      input_stream_errors: 0,
      output_stream_errors: 0,
      monitor_stream_errors: 0,
      monitor_underflow_frames: 0,
      monitor_dropped_frames: 0,
      monitor_buffered_frames: 0,
      monitor_target_frames: 0,
      monitor_primed: false,
      input_sample_rate: 48000,
      input_channels: active,
      input_status: "running",
      output_status: "running",
      monitor_status: "stopped",
    },
    list_output_devices: [],
    list_input_devices: [],
    report_ui_ready: { notice_pending: false },
  };
  let tick = 0;
  window.writes = [];
  window.isTauri = true;
  window.__TAURI_INTERNALS__ = {
    invoke: async (cmd, args) => {
      if (cmd === "get_signal_snapshot") {
        const wave = list(32, (i) => (i < active ? Math.sin(i * 0.42 + tick * 0.45) : 0));
        tick++;
        const channels = wave.map((value, i) => {
          const peak = i < active ? 10 ** ((-24 + value * 21) / 20) : 0;
          return { peak, rms: peak * 0.65 };
        });
        return {
          input: { connected: true, channels: active },
          levels: {
            channels,
            post_fader_channels: channels,
            buses: list(16, silent),
            master: { left: channels[0], right: channels[Math.min(active - 1, 3)] },
          },
          compressor: { channels: wave.map((v) => -15 * Math.max(0, v)), buses: Array(16).fill(0) },
          expander: { channels: wave.map((v) => 18 * Math.min(0, v)), buses: Array(16).fill(0) },
          limiter: { master_reduction_db: 0 },
          rta: { target: { kind: "none", index: 0 }, bins: [] },
        };
      }
      if (cmd === "get_audio_io_state") state.get_audio_io_state.snapshot_sequence++;
      if (cmd === "set_channel_gain_db") {
        window.writes.push([performance.now(), args.gainDb]);
        engine.channels[args.channelIndex].gain_db = args.gainDb;
      }
      return structuredClone(state[cmd] ?? null);
    },
  };
}

async function sweep(browser, url, active) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(simulateMixer, active);
  await page.goto(url);
  await page.getByRole("button", { name: "METERS", exact: true }).first().click();
  await page.waitForTimeout(750);
  const thumb = await page.locator(".mixer-fader-thumb").first().boundingBox();
  const track = await page.locator(".mixer-fader-track").first().boundingBox();
  const x = thumb.x + thumb.width / 2,
    y = thumb.y + thumb.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 96; i++) {
    await page.mouse.move(x, y + track.height * 0.56 * (1 - Math.abs(1 - i / 48)));
    await page.waitForTimeout(8);
  }
  await page.mouse.up();
  await page.waitForTimeout(100);
  const writes = await page.evaluate(() => window.writes);
  const gaps = writes
    .slice(1)
    .map(([time], i) => time - writes[i][0])
    .sort((a, b) => a - b);
  assert(writes.length > 10 && Math.min(...writes.map((w) => w[1])) < -35);
  assert.equal(writes.at(-1)[1], 0, "The fader must return to unity");
  console.log({
    active,
    writes: writes.length,
    p95ms: Math.round(gaps[Math.floor(gaps.length * 0.95)]),
    maxMs: Math.round(gaps.at(-1)),
  });

  await page.setViewportSize({ width: 1200, height: 760 });
  const meters = page.locator(".meter-page canvas");
  assert.equal(await meters.count(), 3);
  for (const row of await meters.all()) {
    await row.focus();
    await page.keyboard.press("End");
    await page.waitForFunction(
      (c) => c.getAttribute("aria-valuenow") === "32",
      await row.elementHandle(),
    );
    const text = await row.getAttribute("aria-valuetext");
    assert.match(text, active === 1 ? /CH 32 · No input/ : /CH 32 · .* dB/);
  }
  assert.deepEqual(errors, []);
  await page.close();
}

async function main() {
  const { preview } = await import("vite");
  const browser = await webkit.launch();
  try {
    const server = await preview({ preview: { host: "127.0.0.1", port: 0, strictPort: false } });
    try {
      for (const count of [1, 32]) await sweep(browser, server.resolvedUrls.local[0], count);
    } finally {
      await server.close();
    }
  } finally {
    await browser.close();
  }
}
exports.simulateMixer = simulateMixer;

if (require.main === module)
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
