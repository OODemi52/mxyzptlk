import { useEffect } from "react";
import { appQueryClient } from "@/provider";
import {
  fetchAudioIoState,
  listInputDevices,
  listOutputDevices,
} from "@/services/api/devices";
import { useInputDeviceStore } from "@/features/audio-devices/stores/input-device-store";
import { useOutputDeviceStore } from "@/features/audio-devices/stores/output-device-store";

const DEFAULT_POLL_INTERVAL_MS = 2000;

export function useAudioDeviceWatcher(
  intervalMs: number = DEFAULT_POLL_INTERVAL_MS,
) {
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

    const logFailure = (
      key: keyof typeof lastErrorLogAt,
      label: string,
      error: unknown,
    ) => {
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

    const tick = async () => {
      if (!active || inFlight || document.visibilityState === "hidden") {
        return;
      }
      inFlight = true;
      try {
        const [inputResult, outputResult, stateResult] =
          await Promise.allSettled([
            listInputDevices(),
            listOutputDevices(),
            fetchAudioIoState(),
          ]);
        if (!active) {
          return;
        }

        if (inputResult.status === "rejected") {
          logFailure("input", "Input device list", inputResult.reason);
        }
        if (outputResult.status === "rejected") {
          logFailure("output", "Output device list", outputResult.reason);
        }
        if (stateResult.status === "rejected") {
          logFailure("state", "Audio device status", stateResult.reason);
          return;
        }

        const audioState = stateResult.value;
        const inputStore = useInputDeviceStore.getState();
        const outputStore = useOutputDeviceStore.getState();
        if (inputResult.status === "fulfilled") {
          inputStore.applySnapshot(inputResult.value, audioState);
        } else {
          inputStore.applyAudioState(audioState);
        }
        if (outputResult.status === "fulfilled") {
          outputStore.applySnapshot(outputResult.value, audioState);
        } else {
          outputStore.applyAudioState(audioState);
        }
        appQueryClient.setQueryData(["audio-io-state"], audioState);
      } finally {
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
      clearNextPoll();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [intervalMs]);
}
