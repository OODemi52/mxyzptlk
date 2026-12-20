import { useAudioIoState } from "@/features/audio-devices/hooks/use-audio-io-state";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useConsoleStore } from "../../stores/console-store";

function rate(hz: number | null) {
  return hz ? hz / 1000 + " kHz" : "—";
}

export function Diagnostics() {
  const { data, error } = useAudioIoState();
  const blockSize = useEngineStore((s) => s.state?.configuration.block_size);
  const open = useConsoleStore((s) => s.setActiveSetupTab);
  if (!data || error)
    return (
      <p className="text-xs text-ink-muted">
        {error ? "Audio status unavailable" : "Checking audio…"}
      </p>
    );
  const paths = [
    ["Input", data.input_status, data.input_sample_rate, data.input_resampling_active],
    ["Program", data.output_status, data.output_sample_rate, data.output_resampling_active],
    ["Monitor", data.monitor_status, data.monitor_sample_rate, data.monitor_resampling_active],
  ] as const;
  const counters = [
    ["Input drops", data.input_dropped_frames],
    ["Input errors", data.input_stream_errors],
    ["Monitor drops", data.monitor_dropped_frames],
    ["Underflows", data.monitor_underflow_frames],
  ] as const;
  return (
    <div className="audio-check">
      <div className="screen-block">
        <div className="screen-caption">
          Audio engine <span>{rate(data.engine_sample_rate)}</span>
        </div>
        <p>
          {blockSize} frames per block · {data.input_channels ?? 0} input channels
        </p>
      </div>
      <div className="audio-paths">
        <div className="path-labels">
          <span>Device</span>
          <span>Status</span>
          <span>Rate</span>
          <span>Resample</span>
        </div>
        {paths.map(([name, status, hz, converts]) => (
          <button
            type="button"
            key={name}
            title={"Configure " + name}
            onClick={() => open(name === "Input" ? "input" : "output")}
          >
            <strong>{name}</strong>
            <span data-state={status}>{status}</span>
            <span>{rate(hz)}</span>
            <span>{status === "running" ? (converts ? "Yes" : "No") : "—"}</span>
            <b aria-hidden="true">›</b>
          </button>
        ))}
      </div>
      <div className="audio-counts">
        {counters.map(([label, value]) => (
          <div className="screen-block" key={label}>
            <span>{label}</span>
            <strong data-warning={value > 0}>{value?.toLocaleString() ?? "—"}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
