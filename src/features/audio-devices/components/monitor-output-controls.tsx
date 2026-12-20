import { Button, Slider } from "@heroui/react";
import { valueMenu } from "@/components/ui/knob/value-actions";
import { NumericReadout } from "@/components/ui/knob/numeric-readout";
import { menuRef, reviewChange } from "@/components/ui/actions/menu";
import { useMonitorPicker } from "./use-monitor-picker";
import { useMonitorDeviceStore } from "../stores/monitor-device-store";

import { AppSelect } from "@/components/ui/app-select";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useAudioIoState } from "../hooks/use-audio-io-state";
import { useOutputDeviceStore } from "../stores/output-device-store";
import { isProgramOutputRunning } from "../audio-state";

export function MonitorOutputControls() {
  const devices = useOutputDeviceStore((store) => store.devices);
  const { build } = useMonitorPicker();
  const { data: audioState } = useAudioIoState();
  const gainDb = useEngineStore((store) => store.state?.monitor_gain_db ?? 0);
  const muted = useEngineStore((store) => store.state?.monitor_muted ?? false);
  const setMonitorGain = useEngineStore((store) => store.setMonitorGain);
  const setMonitorMute = useEngineStore((store) => store.setMonitorMute);
  const { busy, change } = useMonitorDeviceStore();
  const changeDevice = (id: string | null) => audioState && change(audioState, id);
  const levelEntry = { value: gainDb, min: -60, max: 12, commit: setMonitorGain };
  const selectedId = audioState?.selected_monitor_device_id ?? null;
  const programRunning = isProgramOutputRunning(audioState);
  const waitingForProgram = selectedId !== null && !programRunning;
  const selectedAvailable =
    selectedId === null || devices.some((device) => device.id === selectedId);
  return (
    <div
      ref={menuRef(build)}
      className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950/45 p-2"
    >
      <div className="device-assignment flex flex-wrap items-center gap-2">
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
                : device.name + (device.is_default ? " · Default" : ""),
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
          onPress={async () => {
            if (
              await reviewChange({
                title: "Disarm monitor output?",
                detail: devices.find((device) => device.id === selectedId)?.name,
                message:
                  "Headphone monitoring and solo listening will stop. Program output will continue.",
                accept: "Disarm monitor",
              })
            )
              void changeDevice(null);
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
            ref={menuRef(() =>
              valueMenu({ id: "monitor", label: "Monitor level", entry: levelEntry }),
            )}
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
          <div className="monitor-level-value">
            <NumericReadout
              control="monitor"
              key={selectedId}
              label="Monitor level"
              disabled={false}
              text={gainDb.toFixed(1) + " dB"}
              entry={levelEntry}
            />
          </div>
        </div>
      )}
    </div>
  );
}
