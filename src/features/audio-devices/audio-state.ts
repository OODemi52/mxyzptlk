import type { AudioIoStateSnapshot } from "@/features/engine/types";

export function isProgramOutputRunning(state: AudioIoStateSnapshot | null | undefined): boolean {
  return (
    state?.selected_output_device_id !== null &&
    state?.selected_output_device_id !== undefined &&
    state.output_status === "running" &&
    state.output_error === null
  );
}

// A one-time default selection is bound to the ID displayed in the menu.
// A disappearing headset must never make a private solo follow a new default.
export function monitorChoiceError(
  requestedId: string,
  programId: string | null,
  currentMonitorId: string | null,
  latest: AudioIoStateSnapshot,
  devices: ReadonlyArray<{ id: string; is_default: boolean }>,
  useDefault: boolean,
): string | null {
  if (!isProgramOutputRunning(latest)) return "Start Program before choosing Monitor.";
  if (
    latest.selected_output_device_id !== programId ||
    latest.selected_monitor_device_id !== currentMonitorId
  )
    return "Output selection changed. Open Monitor and choose the device again.";
  if (requestedId === programId) return "Program and Monitor need separate outputs.";
  const device = devices.find((item) => item.id === requestedId);
  if (!device) return "That output disconnected. Choose another monitor device.";
  if (useDefault && !device.is_default)
    return "The system output changed. Check its name and choose it again.";
  return null;
}

// These are the channels exposed by the open stream. A jack or downstream
// interface can still be wired differently, so never infer speaker layout.
export function outputLayout(channels: number | null | undefined) {
  if (!channels || channels < 1) return "";
  if (channels === 1) return "Mono sum";
  return channels === 2 ? "Stereo" : "L/R · 1–2";
}
