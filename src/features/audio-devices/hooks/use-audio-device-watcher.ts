import { useEffect } from "react";
import { appQueryClient } from "@/provider";
import { fetchAudioIoState, listInputDevices, listOutputDevices } from "@/services/api/devices";
import { useInputDeviceStore } from "@/features/audio-devices/stores/input-device-store";
import { useOutputDeviceStore } from "@/features/audio-devices/stores/output-device-store";
import { acceptAudioSnapshot, useDiagnosticsStore } from "../stores/diagnostics-store";

const DEFAULT_POLL_INTERVAL_MS = 2000;

export function useAudioDeviceWatcher(intervalMs: number = DEFAULT_POLL_INTERVAL_MS) {
  useEffect(() => {
    let active = true;
    let inFlight = false;
    let pollAfterFlight = false;
    let timeoutId: number | null = null;
    const lastErrorLogAt = {
      input: 0,
      output: 0,
      state: 0,
    };

    const logFailure = (key: keyof typeof lastErrorLogAt, label: string, error: unknown) => {
      const now = Date.now();
      if (now - lastErrorLogAt[key] >= 10_000) {
        console.warn(`${label} unavailable`, error);
        lastErrorLogAt[key] = now;
      }
    };

    const clearNextPoll = () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
    };

    const schedulePoll = () => {
      clearNextPoll();
      if (!active || document.visibilityState === "hidden") {
        return;
      }
      timeoutId = window.setTimeout(() => {
        timeoutId = null;
        void tick();
      }, intervalMs);
    };

    // Driver enumeration can take much longer than a snapshot, especially
    // during a hot plug. Keep at most one request per list outstanding and
    // never make diagnostics or the opposite list wait for it.
    const pending = { input: false, output: false };
    const scan = async (path: "input" | "output", read: ReturnType<typeof fetchAudioIoState>) => {
      if (pending[path]) return;
      pending[path] = true;
      const input = path === "input";
      const store = input ? useInputDeviceStore : useOutputDeviceStore;
      const previous = store.getState().devices;
      try {
        const [devices, sample] = await Promise.allSettled([
          input ? listInputDevices() : listOutputDevices(),
          read,
        ]);
        if (!active) return;
        if (devices.status === "rejected") {
          logFailure(path, input ? "Input device list" : "Output device list", devices.reason);
          return;
        }
        if (sample.status === "rejected") return;
        const current = store.getState();
        const latest = useDiagnosticsStore.getState().sample;
        // Don't restore an old name, availability or system default after
        // another refresh or a new device selection.
        if (
          current.devices !== previous ||
          !latest ||
          (input
            ? latest.input_generation !== sample.value.input_generation ||
              latest.selected_input_device_id !== sample.value.selected_input_device_id
            : latest.output_generation !== sample.value.output_generation ||
              latest.monitor_generation !== sample.value.monitor_generation ||
              latest.selected_output_device_id !== sample.value.selected_output_device_id ||
              latest.selected_monitor_device_id !== sample.value.selected_monitor_device_id)
        )
          return;
        const same =
          devices.value.length === previous.length &&
          devices.value.every((device, index) => {
            const old = previous[index];
            return (
              old?.id === device.id &&
              old.name === device.name &&
              old.is_default === device.is_default
            );
          });
        current.applySnapshot(same ? previous : devices.value, latest);
      } finally {
        pending[path] = false;
      }
    };

    let slowRead: number | undefined;
    const tick = async () => {
      if (!active || inFlight || document.visibilityState === "hidden") {
        return;
      }
      inFlight = true;
      const previous = useDiagnosticsStore.getState().sample;
      const unavailable = () => {
        if (active && previous === useDiagnosticsStore.getState().sample)
          useDiagnosticsStore.setState({ unavailable: true });
      };
      slowRead = window.setTimeout(unavailable, Math.max(4000, 2 * intervalMs));
      try {
        const read = fetchAudioIoState();
        void scan("input", read);
        void scan("output", read);
        const sample = await read;
        if (!active) return;
        const audioState = acceptAudioSnapshot(sample);
        if (audioState !== sample) {
          if (audioState !== previous) pollAfterFlight = true;
          return;
        }
        useInputDeviceStore.getState().applyAudioState(audioState);
        useOutputDeviceStore.getState().applyAudioState(audioState);
        appQueryClient.setQueryData(["audio-io-state"], audioState);
      } catch (error) {
        if (active) {
          logFailure("state", "Audio device status", error);
          unavailable();
        }
      } finally {
        window.clearTimeout(slowRead);
        inFlight = false;
        if (pollAfterFlight) {
          pollAfterFlight = false;
          void tick();
        } else {
          schedulePoll();
        }
      }
    };

    const handleVisibilityChange = () => {
      clearNextPoll();
      if (document.visibilityState === "hidden") {
        pollAfterFlight = false;
      } else if (inFlight) {
        pollAfterFlight = true;
      } else {
        void tick();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    void tick();

    return () => {
      active = false;
      window.clearTimeout(slowRead);
      clearNextPoll();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [intervalMs]);
}
