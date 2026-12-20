import { Button, Slider } from "@heroui/react";
import { useState } from "react";

import { AppSelect } from "@/components/ui/app-select";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import {
  clearMonitorOutputDevice,
  fetchAudioIoState,
  setMonitorOutputDevice,
} from "@/services/api/devices";
import { useAudioIoState } from "../hooks/use-audio-io-state";
import { useOutputDeviceStore } from "../stores/output-device-store";
import { isProgramOutputRunning } from "../audio-state";

const PROGRAM_REQUIRED_ERROR = "Program output must be running before monitor output can be armed.";
const PROGRAM_STOPPED_ERROR = "Program output stopped before Monitor Output could be armed.";

export function MonitorOutputControls() {
  const devices = useOutputDeviceStore((store) => store.devices);
  const { data: audioState, refetch } = useAudioIoState();
  const gainDb = useEngineStore((store) => store.state?.monitor_gain_db ?? 0);
  const muted = useEngineStore((store) => store.state?.monitor_muted ?? false);
  const setMonitorGain = useEngineStore((store) => store.setMonitorGain);
  const setMonitorMute = useEngineStore((store) => store.setMonitorMute);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const selectedId = audioState?.selected_monitor_device_id ?? null;
  const programRunning = isProgramOutputRunning(audioState);
  const waitingForProgram = selectedId !== null && !programRunning;
  const selectedAvailable =
    selectedId === null || devices.some((device) => device.id === selectedId);
  const visibleError =
    programRunning && (error === PROGRAM_REQUIRED_ERROR || error === PROGRAM_STOPPED_ERROR)
      ? null
      : error;

  const changeDevice = async (deviceId: string | null) => {
    if (deviceId !== null && !programRunning) {
      setError(PROGRAM_REQUIRED_ERROR);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (deviceId === null) {
        await clearMonitorOutputDevice();
      } else {
        const latestState = await fetchAudioIoState();
        if (!isProgramOutputRunning(latestState)) {
          throw new Error(PROGRAM_STOPPED_ERROR);
        }
        await setMonitorOutputDevice(deviceId);
      }
      await refetch();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/45 p-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[0.65rem] font-semibold uppercase tracking-[0.09em] text-ink-muted">
          Monitor Output
        </span>
        <AppSelect
          ariaLabel="Monitor output device"
          value={selectedAvailable ? selectedId : null}
          options={devices.map((device) => ({
            id: device.id,
            label:
              device.id === audioState?.selected_output_device_id
                ? device.name + " · Program"
                : device.name,
            isDisabled: device.id === audioState?.selected_output_device_id,
            textValue: device.name,
          }))}
          placeholder={
            !programRunning && selectedId === null
              ? "Program output must be running"
              : selectedAvailable
                ? "Optional · separate device"
                : "Disconnected"
          }
          onChange={(next) => {
            if (next !== null) {
              void changeDevice(next);
            }
          }}
          isDisabled={busy || devices.length === 0 || !programRunning}
          compact
          className="min-w-0 flex-1"
        />
        <Button
          size="sm"
          variant="outline"
          isDisabled={busy || selectedId === null}
          onPress={() => {
            if (
              window.confirm(
                "Disarm monitor output? Headphone monitoring and solo listening will stop, but program output will continue.",
              )
            ) {
              void changeDevice(null);
            }
          }}
        >
          Disarm
        </Button>
      </div>

      {waitingForProgram ? (
        <div className="rounded-md border border-amber-400/35 bg-amber-400/8 px-3 py-2 text-xs text-amber-100">
          Monitor is armed but waiting and silent until Program Output is running.
        </div>
      ) : !programRunning ? (
        <div className="rounded-md border border-zinc-700 bg-white/3 px-3 py-2 text-xs text-ink-muted">
          Start Program Output before arming Monitor Output.
        </div>
      ) : null}

      {selectedId === null ? (
        <p className="text-xs text-ink-muted">
          For a headset demo, choose the headset as Program Output. Solo and monitor level require a
          second output.
        </p>
      ) : (
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
          <Button
            size="sm"
            className={muted ? "bg-red-500 text-white" : "bg-zinc-800 text-ink"}
            isDisabled={selectedId === null}
            onPress={() => setMonitorMute(!muted)}
          >
            {muted ? "Muted" : "Mute"}
          </Button>
          <Slider
            aria-label="Monitor level"
            minValue={-60}
            maxValue={12}
            step={0.5}
            value={gainDb}
            isDisabled={selectedId === null}
            onChange={(value) => setMonitorGain(Array.isArray(value) ? (value[0] ?? 0) : value)}
            className="mixer-level-slider min-w-0"
          >
            <Slider.Track className="mixer-level-track relative w-full">
              <Slider.Fill className="mixer-level-fill absolute h-full" />
              <Slider.Thumb className="mixer-level-thumb outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-emerald-300/80" />
            </Slider.Track>
          </Slider>
          <span className="w-14 text-right text-xs tabular-nums text-ink">
            {gainDb.toFixed(1)} dB
          </span>
        </div>
      )}

      {visibleError ? <p className="text-xs text-red-300">{visibleError}</p> : null}
    </div>
  );
}
