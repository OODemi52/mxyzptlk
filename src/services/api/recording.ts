import { invokeTauri } from "./_client";

export function fetchRecordingStatus() {
  return invokeTauri("get_recording_status", null);
}

export function startRecording(name: string, folder: string | null) {
  return invokeTauri("start_recording", { name, folder });
}

export function stopRecording() {
  return invokeTauri("stop_recording", null);
}

export function listRecordingSessions(folder: string | null) {
  return invokeTauri("list_recording_sessions", { folder });
}

export function recoverRecordingSession(path: string) {
  return invokeTauri("recover_recording_session", { path });
}

export function openRecordingSession(path: string) {
  return invokeTauri("open_recording_session", { path });
}

export function fetchPlaybackStatus() {
  return invokeTauri("get_playback_status", null);
}

export function openRecordingPlayback(path: string) {
  return invokeTauri("open_recording_playback", { path });
}

export function setRecordingPlayback(playing: boolean) {
  return invokeTauri("set_recording_playback", { playing });
}

export function seekRecordingPlayback(
  seconds: number,
  loopStartSeconds: number | null,
  loopEndSeconds: number | null,
) {
  return invokeTauri("seek_recording_playback", { seconds, loopStartSeconds, loopEndSeconds });
}

export function setPlaybackProgram(enabled: boolean) {
  return invokeTauri("set_playback_program", { enabled });
}

export function returnToLiveInput() {
  return invokeTauri("return_to_live_input", null);
}

export function saveRecordingMix() {
  return invokeTauri("save_recording_mix", null);
}

export function fetchExportStatus() {
  return invokeTauri("get_export_status", null);
}

export function exportRecordingMix() {
  return invokeTauri("export_recording_mix", null);
}

export function cancelRecordingExport() {
  return invokeTauri("cancel_recording_export", null);
}

export function openRecordingExport(path: string) {
  return invokeTauri("open_recording_export", { path });
}
