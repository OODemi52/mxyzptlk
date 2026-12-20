import assert from "node:assert/strict";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

const {
  initialDiagnostics,
  observeDiagnostics,
  markDiagnostics,
  recentFault,
  devicePaths,
  pathStatus,
  diagnosticHint,
  compactCount,
  counterValue,
  soundcheckReport,
} = await loadModule(new URL("../src/features/audio-devices/diagnostics.ts", import.meta.url));

const snapshot = (snapshot_sequence, changes = {}) => ({
  snapshot_sequence,
  engine_sample_rate: 48000,
  selected_input_device_id: "card",
  input_status: "running",
  input_sample_rate: 96000,
  input_generation: 1,
  input_buffered_frames: 2048,
  input_target_frames: 2048,
  input_primed: true,
  input_underruns: 0,
  input_dropped_frames: 0,
  input_partial_samples: 0,
  input_overloads: 0,
  input_stream_errors: 0,
  selected_output_device_id: "stream",
  output_status: "running",
  output_sample_rate: 48000,
  output_overloads: 0,
  output_stream_errors: 0,
  output_generation: 1,
  selected_monitor_device_id: "headset",
  monitor_status: "running",
  monitor_generation: 1,
  monitor_sample_rate: 44100,
  monitor_buffered_frames: 576,
  monitor_target_frames: 576,
  monitor_primed: true,
  monitor_underflow_frames: 0,
  monitor_dropped_frames: 0,
  monitor_overloads: 0,
  monitor_stream_errors: 0,
  ...changes,
});

test("Soundcheck report keeps session and marked totals while omitting private information", () => {
  const baseline = markDiagnostics(
    observeDiagnostics(initialDiagnostics, snapshot(1, { monitor_underflow_frames: 35 }), 2000),
  );
  const next = observeDiagnostics(
    baseline,
    snapshot(2, {
      input_channels: 32,
      input_resampling_active: true,
      output_channels: 8,
      monitor_channels: 1,
      monitor_underflow_frames: 36,
      input_error: "/Users/private-person/memory",
      selected_input_device_id: "serial-device-999",
      startup_warning: "private-warning",
    }),
    4000,
  );
  const report = soundcheckReport(next, 256, "Intel · test");
  assert.match(report, /Intel · test/);
  assert.match(report, /1970-01-01 00:00:04 UTC/);
  assert.match(report, /Engine · 48000 Hz · 256 frames/);
  assert.match(report, /Input · Recovering · 96000 Hz · Resampled · 32 ch/);
  assert.match(report, /8 ch · L\/R 1–2/);
  assert.match(report, /1 ch · Mono sum/);
  assert.match(report, /target 576 frames at 48000 Hz/);
  assert.match(report, /underruns · 36 session · 1 since mark/);
  assert.doesNotMatch(report, /private|serial-device|headset|\/Users/);
  assert.equal(
    soundcheckReport({ ...next, unavailable: true }, 256, "dev"),
    "Audio status unavailable",
  );
});

test("Mark now preserves session totals and charges only later changes to the interval", () => {
  const initial = snapshot(1, { input_dropped_frames: 1024000, monitor_underflow_frames: 4 });
  const state = observeDiagnostics(initialDiagnostics, initial, 1000);
  assert.equal(recentFault(state), false, "first reading has no recency evidence");
  assert.equal(diagnosticHint(initial, state).title, "Input interruptions");
  const marked = markDiagnostics(state);
  assert.equal(marked.sinceMark, true);
  assert.equal(diagnosticHint(initial, marked), null);
  const later = snapshot(2, { input_dropped_frames: 1024000, monitor_underflow_frames: 5 });
  const next = observeDiagnostics(marked, later, 3000);
  assert.equal(counterValue(later, "input_dropped_frames", next.mark.sample), 0);
  assert.equal(counterValue(later, "monitor_underflow_frames", next.mark.sample), 1);
  assert.equal(counterValue(later, "monitor_underflow_frames"), 5);
  assert.equal(recentFault(next), true);
  assert.equal(next.events[0].message, "+1 underrun");
  assert.equal(diagnosticHint(later, next).title, "Monitor interruptions");
  assert.equal(diagnosticHint(later, next).at, 3000);
  const sessionHint = diagnosticHint(later, { ...next, sinceMark: false });
  assert.equal(
    sessionHint.title,
    "Monitor interruptions",
    "startup totals must not hide newer issues",
  );
  assert.equal(sessionHint.at, 3000);
  assert.equal(recentFault(markDiagnostics(next)), false);
  assert.equal(recentFault({ ...next, sampledAt: 15000 }), false);
});

test("older responses and failed reads cannot roll back visible device, counters or mark", () => {
  const fresh = snapshot(7, { selected_monitor_device_id: "new headset", input_dropped_frames: 3 });
  const marked = markDiagnostics(observeDiagnostics(initialDiagnostics, fresh, 2000));
  const older = observeDiagnostics(marked, snapshot(6), 2500);
  assert.equal(older, marked);
  assert.equal(older.sample.selected_monitor_device_id, "new headset");
  assert.equal(older.mark.sample.input_dropped_frames, 3);
  const unavailable = { ...older, unavailable: true };
  assert.equal(markDiagnostics(unavailable), unavailable);
  assert.equal(markDiagnostics(initialDiagnostics), initialDiagnostics);
});

test("input queue uses source rate, monitor queue uses engine rate, Program has no FIFO", () => {
  const [input, program, monitor] = devicePaths(snapshot(1));
  assert.equal(input.queue.rate, 96000);
  assert.equal(monitor.rate, 44100);
  assert.equal(monitor.queue.rate, 48000);
  assert.equal(program.queue, null);
  assert.equal(pathStatus(input), "Running");
  const [playback] = devicePaths(snapshot(2, { selected_input_device_id: null }));
  assert.equal(playback.playback, true);
  assert.equal(playback.queue, null);
});

test("offline, disarmed, recovering and priming paths are distinct from measured underruns", () => {
  const stopped = snapshot(2, { output_status: "stopped", selected_output_device_id: null });
  const paths = devicePaths(stopped);
  assert.deepEqual(paths.map(pathStatus), ["Running", "Off", "Waiting"]);
  assert.ok(paths.every((device) => device.queue === null));
  assert.equal(diagnosticHint(stopped, initialDiagnostics).title, "Program is off");
  const recovering = snapshot(3, { input_status: "recovering", input_error: "lost" });
  assert.equal(diagnosticHint(recovering, initialDiagnostics).title, "Input is recovering");
  const priming = snapshot(4, { input_primed: false });
  assert.equal(pathStatus(devicePaths(priming)[0]), "Buffering");
  assert.equal(diagnosticHint(priming, initialDiagnostics).title, "Waiting for audio");
});

test("a drop event retains its path and count, a device restart stays in the history", () => {
  let state = observeDiagnostics(initialDiagnostics, snapshot(1), 1000);
  state = observeDiagnostics(
    state,
    snapshot(2, { input_dropped_frames: 7, input_underruns: 1 }),
    3000,
  );
  assert.equal(state.events[0].path, "Input");
  assert.equal(state.events[0].message, "+7 dropped frames · +1 underrun");
  state = observeDiagnostics(
    state,
    snapshot(3, {
      input_dropped_frames: 7,
      input_underruns: 1,
      output_generation: 2,
      selected_monitor_device_id: "wired device",
      monitor_generation: 2,
    }),
    5000,
  );
  assert.deepEqual(
    state.events.slice(0, 2).map((e) => [e.path, e.message]),
    [
      ["Program", "Device restarted"],
      ["Monitor", "Changed device"],
    ],
  );
  for (let i = 4; i < 150; ++i) {
    state = observeDiagnostics(state, snapshot(i, { monitor_dropped_frames: i }), i * 2000);
  }
  assert.equal(state.events.length, 24);
  assert.equal(state.events[0].at, 149 * 2000);
});

test("a recovered stream between consecutive polls still has a recovery timestamp", () => {
  const initial = observeDiagnostics(initialDiagnostics, snapshot(1), 1000);
  const recovered = snapshot(2, {
    output_last_recovered_at_epoch_ms: 1600,
    output_overloads: 1,
    output_stream_errors: 1,
  });
  const next = observeDiagnostics(initial, recovered, 2000);
  assert.deepEqual(
    next.events.map((e) => [e.kind, e.at]),
    [
      ["fault", 2000],
      ["recovery", 1600],
    ],
  );
  assert.equal(diagnosticHint(recovered, next).title, "Program stream error");
  const same = observeDiagnostics(next, { ...recovered, snapshot_sequence: 3 }, 4000);
  assert.equal(same.events, next.events);
});

test("missing counters stay unknown, readable totals remain exact and long counts stay compact", () => {
  const key = "input_dropped_frames";
  assert.equal(counterValue({}, key), null);
  assert.equal(compactCount(null), "—");
  assert.equal(compactCount(1024000), (1024000).toLocaleString());
  assert.equal(compactCount(522500000), "522.5M");
});

test("the latest change controls the hint even when a different counter on that path is older", () => {
  const first = observeDiagnostics(
    initialDiagnostics,
    snapshot(1, { input_partial_samples: 1 }),
    1000,
  );
  const later = snapshot(2, { input_partial_samples: 1, input_underruns: 1 });
  const next = observeDiagnostics(first, later, 3000);
  const hint = diagnosticHint(later, next);
  assert.equal(hint.title, "Input interruptions");
  assert.equal(hint.at, 3000);
});

test("device overloads track missed deadlines separately from stream failures", () => {
  for (const [key, path] of [
    ["input_overloads", "Input"],
    ["output_overloads", "Program"],
    ["monitor_overloads", "Monitor"],
  ]) {
    const first = markDiagnostics(
      observeDiagnostics(initialDiagnostics, snapshot(1, { [key]: 2 }), 1000),
    );
    const later = snapshot(2, { [key]: 3 });
    const next = observeDiagnostics(first, later, 3000);
    assert.equal(next.events[0].path, path);
    assert.equal(next.events[0].message, "+1 device overload");
    assert.equal(diagnosticHint(later, next).title, "Device overload");
    assert.equal(counterValue(later, "output_stream_errors"), 0);
    assert.equal(diagnosticHint(later, markDiagnostics(next)), null);
  }
});

test("generation changes while reconnecting one device keep one outage in history", () => {
  let state = observeDiagnostics(initialDiagnostics, snapshot(1), 1000);
  for (let i = 2; i <= 80; i++) {
    state = observeDiagnostics(
      state,
      snapshot(i, {
        output_status: "recovering",
        output_generation: i,
        output_retry_attempt: i - 1,
        output_error: "Disconnected",
      }),
      2000 * i,
    );
  }
  assert.equal(state.events.length, 1);
  assert.equal(state.events[0].message, "Waiting for the selected device");
  state = observeDiagnostics(
    state,
    snapshot(81, { output_generation: 81, output_last_recovered_at_epoch_ms: 161000 }),
    162000,
  );
  assert.deepEqual(
    state.events.map((e) => e.kind),
    ["recovery", "fault"],
  );
});
