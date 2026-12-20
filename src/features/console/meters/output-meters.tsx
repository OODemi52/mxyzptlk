import { menuRef } from "@/components/ui/actions/menu";
import { outputMenu } from "@/features/actions/page-menu";
import { useMonitorPicker } from "@/features/audio-devices/components/use-monitor-picker";
import { isProgramOutputRunning, outputLayout } from "@/features/audio-devices/audio-state";
import { useAudioIoState } from "@/features/audio-devices/hooks/use-audio-io-state";
import { useOutputDeviceStore } from "@/features/audio-devices/stores/output-device-store";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { usePlaybackStatus } from "@/features/recording/hooks/use-playback-status";
import { useConsoleStore } from "../stores/console-store";
import { PeakLanes } from "./peak-lanes";

function OutputMeter({
  monitor,
  expanded,
  build,
}: {
  monitor: boolean;
  expanded: boolean;
  build: typeof outputMenu;
}) {
  const { data: io } = useAudioIoState();
  const { data: playback } = usePlaybackStatus();
  const route = monitor ? "monitor" : "program";
  const deviceId = monitor ? io?.selected_monitor_device_id : io?.selected_output_device_id;
  const channels = monitor ? io?.monitor_channels : io?.output_channels;
  const layout = outputLayout(channels);
  const rate = monitor ? io?.monitor_sample_rate : io?.output_sample_rate;
  const error = monitor ? io?.monitor_error : io?.output_error;
  const status = monitor ? io?.monitor_status : io?.output_status;
  const device = useOutputDeviceStore((s) => s.devices.find((d) => d.id === deviceId));
  const muted = useEngineStore((s) => (monitor ? s.state?.monitor_muted : s.state?.master_muted));
  const solo = useEngineStore((s) =>
    monitor &&
    s.state &&
    (s.state.channels.some((c) => c.solo) || s.state.buses.some((b) => b.solo))
      ? s.state.solo_mode.toUpperCase()
      : null,
  );
  const privatePlayback = !monitor && playback?.active && !playback.program_enabled;
  // Program drives the render callback. Monitor cannot play independently
  // even if its device stream has already been opened.
  const programRunning = isProgramOutputRunning(io);
  const waiting = monitor && deviceId && !programRunning;
  const running = programRunning && deviceId && status === "running" && !error;
  const label = !io
    ? "Checking"
    : !deviceId
      ? "Disarmed"
      : waiting
        ? "Waiting"
        : error
          ? "Error"
          : !running
            ? status
            : privatePlayback
              ? "Gated"
              : muted
                ? "Muted"
                : "Running";
  const source = waiting
    ? "Start Program"
    : monitor
      ? solo
        ? "Solo · " + solo
        : "Main LR"
      : privatePlayback
        ? "Monitor-only playback"
        : "Main LR";

  return (
    <div
      className="screen-block output-meter"
      role="group"
      aria-label={monitor ? "Monitor output meter" : "Program output meter"}
      aria-haspopup="menu"
      title={
        channels === 1
          ? "The device combines L and R to mono. The meters show both sides before the sum."
          : layout || undefined
      }
      aria-description={layout || undefined}
      data-mono={channels === 1}
      tabIndex={0}
      ref={menuRef(build)}
      data-live={running && !muted && !privatePlayback ? "true" : "false"}
    >
      <h3 className="screen-caption">
        {monitor ? "Monitor" : "Program"}
        <span>{label === "Running" && channels === 1 ? layout : label}</span>
      </h3>
      {expanded && (
        <div className="output-source">
          <span>{source}</span>
          <span aria-hidden="true">→</span>
          <strong className="truncate" title={device?.name}>
            {device?.name || (deviceId ? "Device unavailable" : "No device")}
          </strong>
          {!!rate && <span>{rate / 1000} kHz</span>}
        </div>
      )}
      <PeakLanes source={route} />
    </div>
  );
}

export function OutputMeters({ expanded = false }: { expanded?: boolean }) {
  const picker = useMonitorPicker();
  return (
    <div className="output-meters" data-expanded={expanded}>
      <div className="screen-caption">
        <span>
          Engine outputs · <span className="normal-case">dBFS</span>
        </span>
        <button
          type="button"
          onClick={() => {
            const navigation = useConsoleStore.getState();
            navigation.setActiveSetupTab("output");
            navigation.setActiveTab("setup");
          }}
        >
          Output setup ›
        </button>
      </div>
      <OutputMeter monitor={false} expanded={expanded} build={outputMenu} />
      <OutputMeter monitor expanded={expanded} build={picker.build} />
      {expanded && (
        <p>
          Meters show L and R before mono summing and device volume. Stereo goes to outputs 1 and 2.
          Disarmed devices receive no audio.
        </p>
      )}
    </div>
  );
}
