import { create } from "zustand";

import {
  fetchAudioIoState,
  clearInputDevice as apiClearInputDevice,
  listInputDevices as apiListInputDevices,
  setInputDevice as apiSetInputDevice,
} from "@/services/api/devices";
import type { AudioIoStateSnapshot, InputDeviceInfo } from "../../engine/types";
import { appQueryClient } from "@/provider";
import { acceptAudioSnapshot } from "./diagnostics-store";
import { reviewDevice } from "../review-device";

type InputDeviceStore = {
  devices: InputDeviceInfo[];
  selectedDeviceId: string | null;
  selectedDeviceName: string | null;
  selectedDeviceAvailable: boolean;
  sampleRate: number | null;
  resamplingActive: boolean;
  isChanging: boolean;
  error: string | null;
  applySnapshot: (devices: InputDeviceInfo[], audioState: AudioIoStateSnapshot) => void;
  applyAudioState: (audioState: AudioIoStateSnapshot) => void;
  refreshDevices: () => Promise<void>;
  selectDevice: (id: string) => Promise<void>;
  clearDevice: () => Promise<void>;
};

export const useInputDeviceStore = create<InputDeviceStore>((set) => ({
  devices: [],
  selectedDeviceId: null,
  selectedDeviceName: null,
  selectedDeviceAvailable: true,
  sampleRate: null,
  resamplingActive: false,
  isChanging: false,
  error: null,
  applySnapshot: (devices, audioState) => {
    const selectedId = audioState.selected_input_device_id;
    const match =
      selectedId === null ? null : (devices.find((device) => device.id === selectedId) ?? null);
    set({
      devices,
      selectedDeviceId: selectedId,
      selectedDeviceName: match?.name ?? null,
      selectedDeviceAvailable: selectedId === null || match !== null,
      sampleRate: audioState.input_sample_rate,
      resamplingActive: audioState.input_resampling_active,
    });
  },
  applyAudioState: (audioState) => {
    set((store) => {
      const selectedId = audioState.selected_input_device_id;
      const selectionUnchanged = selectedId === store.selectedDeviceId;
      return {
        selectedDeviceId: selectedId,
        selectedDeviceName: selectionUnchanged ? store.selectedDeviceName : null,
        selectedDeviceAvailable: selectionUnchanged ? store.selectedDeviceAvailable : true,
        sampleRate: audioState.input_sample_rate,
        resamplingActive: audioState.input_resampling_active,
      };
    });
  },
  refreshDevices: async () => {
    try {
      const [devices, audioState] = await Promise.all([apiListInputDevices(), fetchAudioIoState()]);
      // Device enumeration may finish after a more recent status request.
      const latest = acceptAudioSnapshot(audioState);
      const store = useInputDeviceStore.getState();
      if (latest !== audioState) {
        store.applyAudioState(latest);
        return;
      }
      store.applySnapshot(devices, latest);
      appQueryClient.setQueryData(["audio-io-state"], latest);
    } catch (error) {
      console.error(error);
    }
  },
  selectDevice: async (id) => {
    const before = useInputDeviceStore.getState();
    if (before.isChanging) return;
    set({ isChanging: true, error: null });
    try {
      if (!(await reviewDevice("input", id, before))) return;
      await apiSetInputDevice(id);
    } catch (error) {
      console.error(error);
      set({ error: error instanceof Error ? error.message : String(error) });
    } finally {
      // Only the device state changes. A separate mix read can replay old edits.
      await useInputDeviceStore.getState().refreshDevices();
      set({ isChanging: false });
    }
  },
  clearDevice: async () => {
    if (useInputDeviceStore.getState().isChanging) return;
    set({ isChanging: true, error: null });
    try {
      await apiClearInputDevice();
      await useInputDeviceStore.getState().refreshDevices();
      await appQueryClient.invalidateQueries({ queryKey: ["audio-io-state"] });
    } catch (error) {
      console.error(error);
      set({ error: error instanceof Error ? error.message : String(error) });
    } finally {
      set({ isChanging: false });
    }
  },
}));
