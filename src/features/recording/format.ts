import type { ExportStatus, PlaybackStatus, RecordingSession, RecordingStatus } from "./types";

export function recordingDuration(frames: number, sampleRate: number): string {
  const totalSeconds = Number.isFinite(frames) && Number.isFinite(sampleRate) && sampleRate > 0
    ? Math.max(0, Math.floor(frames / sampleRate))
    : 0;
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const seconds = totalSeconds % 60;
  const clock = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  return hours ? `${hours}:${clock}` : clock;
}

export function recordingSize(frames: number, channels: number): string {
  // The recorder stores one float32 sample per input channel per frame.
  const bytes = Math.max(0, frames) * Math.max(0, channels) * 4;
  if (!Number.isFinite(bytes)) return "—";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GiB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MiB`;
}

export function recordingLabel(status: RecordingStatus | undefined): string {
  if (!status) return "Recorder unavailable";
  if (status.finishing) return "Finishing recording";
  if (status.recording) return "Recording";
  if (status.error) return "Recording stopped with an error";
  return status.session_path ? "Recording saved" : "Ready to record";
}

export function canRecoverRecording(
  session: RecordingSession,
  status: RecordingStatus | undefined,
): boolean {
  if (!status || status.recording || status.finishing) return false;
  return session.state !== "complete" && !session.recovered;
}

export function canRemixRecording(
  session: RecordingSession,
  status: RecordingStatus | undefined,
): boolean {
  return !!status && !status.recording && !status.finishing
    && (session.state === "complete" || session.recovered) && session.frames > 0;
}

export function playbackTime(seconds: number): string {
  return recordingDuration(seconds, 1);
}

export function playbackLabel(status: PlaybackStatus | undefined): string {
  if (!status) return "Playback status unavailable";
  if (!status.active) return "Live input";
  const mode = status.program_enabled ? "Program enabled" : "Monitor only";
  return `${status.playing ? "Playing" : "Paused"} · ${mode}`;
}

export function clampPlaybackPosition(seconds: number, duration: number): number {
  if (!Number.isFinite(seconds) || !Number.isFinite(duration)) return 0;
  return Math.max(0, Math.min(seconds, duration));
}

export function isPlaybackLoopValid(start: number | null, end: number | null, duration: number): boolean {
  return start !== null && end !== null
    && Number.isFinite(start) && Number.isFinite(end) && Number.isFinite(duration)
    && start >= 0 && end <= duration && end - start >= 0.05;
}

export function exportProgress(status: ExportStatus | undefined): number {
  if (!status) return 0;
  if (status.complete) return 1;
  if (!Number.isFinite(status.frames) || !Number.isFinite(status.total_frames) || status.total_frames <= 0) return 0;
  return Math.max(0, Math.min(1, status.frames / status.total_frames));
}

export function exportLabel(status: ExportStatus | undefined): string {
  if (!status) return "Export status unavailable";
  if (status.cancelling) return "Finishing cancellation";
  if (status.exporting) return "Exporting stereo mix";
  if (status.error) return "Export failed";
  if (status.cancelled) return "Export cancelled · partial audio kept";
  if (status.complete) return "Stereo export complete";
  return "Stereo export";
}
