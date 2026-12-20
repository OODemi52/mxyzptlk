import { invokeTauri } from "./_client";
import type {
  AudioIoStateSnapshot,
  InputDeviceInfo,
  OutputDeviceInfo,
} from "@/features/engine/types";

export async function listInputDevices(): Promise<InputDeviceInfo[]> {
  return invokeTauri("list_input_devices", null);
}

export async function setInputDevice(deviceId: string): Promise<void> {
  await invokeTauri("set_input_device", { deviceId });
}

export async function clearInputDevice(): Promise<void> {
  await invokeTauri("clear_input_device", null);
}

export async function listOutputDevices(): Promise<OutputDeviceInfo[]> {
  return invokeTauri("list_output_devices", null);
}

export async function setOutputDevice(deviceId: string): Promise<void> {
  await invokeTauri("set_output_device", { deviceId });
}

export async function clearOutputDevice(): Promise<void> {
  await invokeTauri("clear_output_device", null);
}

export async function setMonitorOutputDevice(deviceId: string): Promise<void> {
  await invokeTauri("set_monitor_output_device", { deviceId });
}

export async function clearMonitorOutputDevice(): Promise<void> {
  await invokeTauri("clear_monitor_output_device", null);
}

export async function fetchAudioIoState(): Promise<AudioIoStateSnapshot> {
  return invokeTauri("get_audio_io_state", null);
}
