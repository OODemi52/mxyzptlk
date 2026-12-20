import { create } from "zustand";

import {
  fetchAudioIoState,
  clearOutputDevice as apiClearOutputDevice,
  listOutputDevices as apiListOutputDevices,
  setOutputDevice as apiSetOutputDevice,
} from "@/services/api/devices";
import type { AudioIoStateSnapshot, OutputDeviceInfo } from "../../engine/types";
import { appQueryClient } from "@/provider";
import { acceptAudioSnapshot } from "./diagnostics-store";
import { reviewDevice } from "../review-device";

type OutputDeviceStore = {
  devices: OutputDeviceInfo[];
  selectedDeviceId: string | null;
  selectedDeviceName: string | null;
  selectedDeviceAvailable: boolean;
  sampleRate: number | null;
  resamplingActive: boolean;
  isChanging: boolean;
  error: string | null;
  applySnapshot: (devices: OutputDeviceInfo[], audioState: AudioIoStateSnapshot) => void;
  applyAudioState: (audioState: AudioIoStateSnapshot) => void;
  refreshDevices: () => Promise<void>;
  selectDevice: (id: string) => Promise<void>;
  clearDevice: () => Promise<void>;
};

export const useOutputDeviceStore = create<OutputDeviceStore>((set) => ({
  devices: [],
  selectedDeviceId: null,
  selectedDeviceName: null,
  selectedDeviceAvailable: true,
  sampleRate: null,
  resamplingActive: false,
  isChanging: false,
  error: null,
  applySnapshot: (devices, audioState) => {
    const selectedId = audioState.selected_output_device_id;
    const match =
      selectedId === null ? null : (devices.find((device) => device.id === selectedId) ?? null);
    set({
      devices,
      selectedDeviceId: selectedId,
      selectedDeviceName: match?.name ?? null,
      selectedDeviceAvailable: selectedId === null || match !== null,
      sampleRate: audioState.output_sample_rate,
      resamplingActive: audioState.output_resampling_active,
    });
  },
  applyAudioState: (audioState) => {
    set((store) => {
      const selectedId = audioState.selected_output_device_id;
      const selectionUnchanged = selectedId === store.selectedDeviceId;
      return {
        selectedDeviceId: selectedId,
        selectedDeviceName: selectionUnchanged ? store.selectedDeviceName : null,
        selectedDeviceAvailable: selectionUnchanged ? store.selectedDeviceAvailable : true,
        sampleRate: audioState.output_sample_rate,
        resamplingActive: audioState.output_resampling_active,
      };
    });
  },
  refreshDevices: async () => {
    try {
      const [devices, audioState] = await Promise.all([
        apiListOutputDevices(),
        fetchAudioIoState(),
      ]);
      // Device enumeration may finish after a more recent status request.
      const latest = acceptAudioSnapshot(audioState);
      const store = useOutputDeviceStore.getState();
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
    const before = useOutputDeviceStore.getState();
    if (before.isChanging) return;
    set({ isChanging: true, error: null });
    try {
      if (!(await reviewDevice("program", id, before))) return;
      await apiSetOutputDevice(id);
    } catch (error) {
      console.error(error);
      set({ error: error instanceof Error ? error.message : String(error) });
    } finally {
      // The engine remembers the exact device for retry even when start fails.
      await useOutputDeviceStore.getState().refreshDevices();
      set({ isChanging: false });
    }
  },
  clearDevice: async () => {
    if (useOutputDeviceStore.getState().isChanging) return;
    set({ isChanging: true, error: null });
    try {
      await apiClearOutputDevice();
      await useOutputDeviceStore.getState().refreshDevices();
      await appQueryClient.invalidateQueries({ queryKey: ["audio-io-state"] });
    } catch (error) {
      console.error(error);
      set({ error: error instanceof Error ? error.message : String(error) });
    } finally {
      set({ isChanging: false });
    }
  },
}));
