import { create } from "zustand";
import { reviewChange } from "@/components/ui/actions/menu";
import { appQueryClient } from "@/provider";
import {
  clearMonitorOutputDevice,
  fetchAudioIoState,
  listOutputDevices,
  setMonitorOutputDevice,
} from "@/services/api/devices";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import type { AudioIoStateSnapshot } from "@/features/engine/types";
import { PLAYBACK_STATUS_KEY } from "@/features/recording/hooks/use-playback-status";
import {
  useCommandStatusStore,
  describeCommandError,
} from "@/features/status/stores/command-status-store";
import { monitorChoiceError } from "../audio-state";
import { useOutputDeviceStore } from "./output-device-store";

type MonitorDeviceStore = {
  busy: boolean;
  change: (state: AudioIoStateSnapshot, id: string | null, useDefault?: boolean) => Promise<void>;
};

export const useMonitorDeviceStore = create<MonitorDeviceStore>((set, get) => ({
  busy: false,
  change: async (shown, id, useDefault = false) => {
    if (get().busy || useOutputDeviceStore.getState().isChanging) return;
    set({ busy: true });
    try {
      if (id === null) {
        const latest = await fetchAudioIoState();
        if (latest.selected_monitor_device_id !== shown.selected_monitor_device_id)
          throw new Error("Monitor changed before it could be disarmed. Check the current device.");
        await clearMonitorOutputDevice();
      } else {
        const outputsBefore = useOutputDeviceStore.getState().devices;
        const name = outputsBefore.find((device) => device.id === id)?.name;
        if (!name) throw new Error("That output disconnected. Choose another monitor device.");
        const engine = useEngineStore.getState().state;
        const solo =
          engine?.channels.some((ch) => ch.solo) || engine?.buses.some((bus) => bus.solo);
        const playback = appQueryClient.getQueryData<{ active: boolean }>(PLAYBACK_STATUS_KEY);
        if (solo || playback?.active) {
          if (
            !(await reviewChange({
              title: "Switch monitor output?",
              detail: name,
              message: `This device will hear the current ${solo ? "solo" : "playback"}. Check that it is a private listening output. Program stays on its assigned device.`,
              accept: "Switch monitor",
            }))
          )
            return;
        }
        // A confirmation can stay open while a headset is disconnected or
        // System Settings changes. Check the exact device again afterwards.
        const [state, outputs] = await Promise.all([fetchAudioIoState(), listOutputDevices()]);
        const error = monitorChoiceError(
          id,
          shown.selected_output_device_id,
          shown.selected_monitor_device_id,
          state,
          outputs,
          useDefault,
        );
        if (error) throw new Error(error);
        if (
          useOutputDeviceStore.getState().isChanging ||
          outputs.find((d) => d.id === id)?.name !== name
        )
          throw new Error("Outputs changed. Choose the monitor device again.");
        await setMonitorOutputDevice(id);
      }
    } catch (error) {
      useCommandStatusStore.getState().show(describeCommandError(error));
    } finally {
      await appQueryClient.invalidateQueries({ queryKey: ["audio-io-state"] });
      set({ busy: false });
    }
  },
}));
