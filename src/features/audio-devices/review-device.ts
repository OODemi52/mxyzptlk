import { reviewChange } from "@/components/ui/actions/menu";
import { fetchAudioIoState, listInputDevices, listOutputDevices } from "@/services/api/devices";
import type { InputDeviceInfo, OutputDeviceInfo } from "@/features/engine/types";
import { acceptAudioSnapshot, useDiagnosticsStore } from "./stores/diagnostics-store";

type DeviceList = {
  selectedDeviceId: string | null;
  selectedDeviceName: string | null;
  devices: readonly (InputDeviceInfo | OutputDeviceInfo)[];
};

// Changing an active endpoint retires its old stream before opening the new
// one. Reject stale picks before that happens, including re-used device IDs.
export async function reviewDevice(path: "input" | "program", id: string, before: DeviceList) {
  const input = path === "input";
  const requested = before.devices.find((device) => device.id === id);
  if (!requested) throw new Error("That device disconnected. Check the device list.");
  const previous = before.selectedDeviceId;
  const sample = useDiagnosticsStore.getState().sample;
  if (
    previous === id &&
    sample &&
    (input
      ? sample.input_status === "running" && !sample.input_error
      : sample.output_status === "running" && !sample.output_error)
  )
    return false;
  if (previous !== null && id !== previous) {
    const approved = await reviewChange({
      title: input ? "Switch mixer input?" : "Switch Program output?",
      detail: (before.selectedDeviceName ?? "Previous device") + " → " + requested.name,
      message: input
        ? "The live input will pause. Existing patch assignments will use channels on the new device."
        : "Program and Monitor will pause. If the new device fails to open, the previous output will stay disconnected.",
      accept: input ? "Switch input" : "Switch Program",
    });
    if (!approved) return false;
  }
  const [raw, devices] = await Promise.all([
    fetchAudioIoState(),
    input ? listInputDevices() : listOutputDevices(),
  ]);
  const current = acceptAudioSnapshot(raw);
  if ((input ? current.selected_input_device_id : current.selected_output_device_id) !== previous)
    throw new Error("The selected device changed. Check the current assignment and try again.");
  if (!input && current.selected_monitor_device_id === id)
    throw new Error("Program and Monitor need separate outputs.");
  if (devices.find((device) => device.id === id)?.name !== requested.name)
    throw new Error("That device changed or disconnected. Check the device list.");
  return true;
}
