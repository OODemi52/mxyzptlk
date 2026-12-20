import assert from "node:assert/strict";
import test from "node:test";

import { loadModule } from "./helpers/load-module.mjs";

const {
  canRecoverRecording,
  canRemixRecording,
  clampPlaybackPosition,
  exportLabel,
  exportProgress,
  isPlaybackLoopValid,
  playbackLabel,
  playbackTime,
  recordingDuration,
  recordingLabel,
  recordingSize,
} = await loadModule(new URL("../src/features/recording/format.ts", import.meta.url));

const idle = {
  recording: false,
  finishing: false,
  session_path: null,
  name: null,
  sample_rate: 48_000,
  channels: 32,
  frames: 0,
  error: null,
  default_folder: "/recordings",
};
const session = {
  path: "/recordings/service",
  name: "Service",
  created_at_epoch_ms: 0,
  sample_rate: 48_000,
  channels: 32,
  frames: 48_000,
  state: "interrupted",
  recovered: false,
  error: null,
};

test("recording time is based on captured frames, not UI wall time", () => {
  assert.equal(recordingDuration(0, 48_000), "00:00");
  assert.equal(recordingDuration(48_000 * 65, 48_000), "01:05");
  assert.equal(recordingDuration(44_100 * 3661, 44_100), "1:01:01");
  assert.equal(recordingDuration(48_000 * 3600 * 12, 48_000), "12:00:00");
  assert.equal(recordingDuration(47_999, 48_000), "00:00");
});

test("invalid or unavailable recording counts do not show NaN or infinity", () => {
  for (const rate of [0, -1, NaN, Infinity]) {
    assert.equal(recordingDuration(48_000, rate), "00:00");
  }
  assert.equal(recordingDuration(-1, 48_000), "00:00");
  assert.equal(recordingDuration(Infinity, 48_000), "00:00");
  assert.equal(recordingSize(NaN, 32), "—");
});

test("storage estimates use 32-bit samples for every recorded channel", () => {
  assert.equal(recordingSize(0, 32), "0.0 MiB");
  assert.equal(recordingSize(48_000, 32), "5.9 MiB");
  assert.equal(recordingSize(48_000 * 3600, 32), "20.6 GiB");
});

test("recording status distinguishes finalizing and failure from success", () => {
  assert.equal(recordingLabel(undefined), "Recorder unavailable");
  assert.equal(recordingLabel(idle), "Ready to record");
  assert.equal(recordingLabel({ ...idle, recording: true }), "Recording");
  assert.equal(recordingLabel({ ...idle, recording: true, finishing: true }), "Finishing recording");
  assert.equal(recordingLabel({ ...idle, session_path: session.path }), "Recording saved");
  assert.equal(recordingLabel({ ...idle, session_path: session.path, error: "Disk full" }), "Recording stopped with an error");
});

test("recovery cannot modify sessions while a recorder is active or unavailable", () => {
  assert.equal(canRecoverRecording(session, undefined), false);
  assert.equal(canRecoverRecording(session, { ...idle, recording: true }), false);
  assert.equal(canRecoverRecording(session, { ...idle, finishing: true }), false);
  assert.equal(canRecoverRecording(session, idle), true);
  assert.equal(canRecoverRecording({ ...session, state: "failed" }, idle), true);
  assert.equal(canRecoverRecording({ ...session, state: "recording" }, idle), true);
  assert.equal(canRecoverRecording({ ...session, state: "complete" }, idle), false);
  assert.equal(canRecoverRecording({ ...session, recovered: true }, idle), false);
});

test("only complete or recovered, nonempty recordings can replace live input", () => {
  const complete = { ...session, state: "complete" };
  assert.equal(canRemixRecording(complete, idle), true);
  assert.equal(canRemixRecording(complete, undefined), false);
  assert.equal(canRemixRecording(complete, { ...idle, recording: true }), false);
  assert.equal(canRemixRecording(complete, { ...idle, finishing: true }), false);
  assert.equal(canRemixRecording({ ...complete, frames: 0 }, idle), false);
  assert.equal(canRemixRecording({ ...session, recovered: true }, idle), true);
  assert.equal(canRemixRecording({ ...session, recovered: true, frames: 0 }, idle), false);
  for (const state of ["recording", "failed", "interrupted"]) {
    assert.equal(canRemixRecording({ ...session, state }, idle), false);
  }
});

test("playback readouts distinguish monitor-only listening from program audio", () => {
  const playback = {
    active: true,
    playing: false,
    program_enabled: false,
  };
  assert.equal(playbackLabel(undefined), "Playback status unavailable");
  assert.equal(playbackLabel({ ...playback, active: false }), "Live input");
  assert.equal(playbackLabel(playback), "Paused · Monitor only");
  assert.equal(playbackLabel({ ...playback, playing: true }), "Playing · Monitor only");
  assert.equal(playbackLabel({ ...playback, playing: true, program_enabled: true }), "Playing · Program enabled");
  assert.equal(playbackTime(3661.9), "1:01:01");
});

test("seek positions remain within the recording", () => {
  assert.equal(clampPlaybackPosition(15, 60), 15);
  assert.equal(clampPlaybackPosition(-1, 60), 0);
  assert.equal(clampPlaybackPosition(61, 60), 60);
  assert.equal(clampPlaybackPosition(NaN, 60), 0);
  assert.equal(clampPlaybackPosition(1, Infinity), 0);
  assert.equal(clampPlaybackPosition(10, -1), 0);
});

test("A–B loops need ordered markers inside the recording and at least 50 ms", () => {
  assert.equal(isPlaybackLoopValid(0, 10, 60), true);
  assert.equal(isPlaybackLoopValid(0, 0.05, 60), true);
  assert.equal(isPlaybackLoopValid(0, 0.049, 60), false);
  assert.equal(isPlaybackLoopValid(null, 10, 60), false);
  assert.equal(isPlaybackLoopValid(0, null, 60), false);
  assert.equal(isPlaybackLoopValid(10, 5, 60), false);
  assert.equal(isPlaybackLoopValid(-1, 10, 60), false);
  assert.equal(isPlaybackLoopValid(0, 61, 60), false);
  assert.equal(isPlaybackLoopValid(NaN, 10, 60), false);
  assert.equal(isPlaybackLoopValid(0, 10, Infinity), false);
});

test("export progress is bounded and reflects rendered frames", () => {
  assert.equal(exportProgress(undefined), 0);
  assert.equal(exportProgress({ frames: 25, total_frames: 100 }), 0.25);
  assert.equal(exportProgress({ frames: -1, total_frames: 100 }), 0);
  assert.equal(exportProgress({ frames: 101, total_frames: 100 }), 1);
  assert.equal(exportProgress({ frames: 100, total_frames: 0 }), 0);
  assert.equal(exportProgress({ frames: NaN, total_frames: 100 }), 0);
  assert.equal(exportProgress({ frames: 0, total_frames: 100, complete: true }), 1);
});

test("cancelled or failed exports never read as completed", () => {
  assert.equal(exportLabel(undefined), "Export status unavailable");
  assert.equal(exportLabel({}), "Stereo export");
  assert.equal(exportLabel({ exporting: true }), "Exporting stereo mix");
  assert.equal(exportLabel({ exporting: true, cancelling: true }), "Finishing cancellation");
  assert.equal(exportLabel({ cancelled: true }), "Export cancelled · partial audio kept");
  assert.equal(exportLabel({ error: "Disk full" }), "Export failed");
  assert.equal(exportLabel({ complete: true }), "Stereo export complete");
});
