import type { AudioIoStateSnapshot } from "@/features/engine/types";

export function isProgramOutputRunning(
  state: AudioIoStateSnapshot | null | undefined,
): boolean {
  return (
    state?.selected_output_device_id !== null &&
    state?.selected_output_device_id !== undefined &&
    state.output_status === "running" &&
    state.output_error === null
  );
}
