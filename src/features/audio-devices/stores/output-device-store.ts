import { create } from "zustand";

import {
  fetchAudioIoState,
  clearOutputDevice as apiClearOutputDevice,
  listOutputDevices as apiListOutputDevices,
  setOutputDevice as apiSetOutputDevice,
} from "@/services/api/devices";
import type {
  AudioIoStateSnapshot,
  OutputDeviceInfo,
} from "../../engine/types";
import { appQueryClient } from "@/provider";

type OutputDeviceStore = {
  devices: OutputDeviceInfo[];
  selectedDeviceId: string | null;
  selectedDeviceName: string | null;
  selectedDeviceAvailable: boolean;
  sampleRate: number | null;
  resamplingActive: boolean;
  isChanging: boolean;
  error: string | null;
  applySnapshot: (
    devices: OutputDeviceInfo[],
    audioState: AudioIoStateSnapshot,
  ) => void;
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
      selectedId === null
        ? null
        : (devices.find((device) => device.id === selectedId) ?? null);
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
        selectedDeviceName: selectionUnchanged
          ? store.selectedDeviceName
          : null,
        selectedDeviceAvailable: selectionUnchanged
          ? store.selectedDeviceAvailable
          : true,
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
      useOutputDeviceStore.getState().applySnapshot(devices, audioState);
    } catch (error) {
      console.error(error);
    }
  },
  selectDevice: async (id) => {
    set({ isChanging: true, error: null });
    try {
      await apiSetOutputDevice(id);
      await useOutputDeviceStore.getState().refreshDevices();
      await appQueryClient.invalidateQueries({ queryKey: ["audio-io-state"] });
    } catch (error) {
      console.error(error);
      set({ error: error instanceof Error ? error.message : String(error) });
    } finally {
      set({ isChanging: false });
    }
  },
  clearDevice: async () => {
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
