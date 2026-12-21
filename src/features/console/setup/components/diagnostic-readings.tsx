import { outputLayout } from "@/features/audio-devices/audio-state";
import {
  CaretRightIcon,
  CheckCircleIcon,
  HeadphonesIcon,
  MicrophoneStageIcon,
  SpeakerHighIcon,
  WarningIcon,
} from "@phosphor-icons/react/dist/ssr";

import {
  clockTime,
  compactCount,
  counterValue,
  devicePaths,
  diagnosticHint,
  pathStatus,
  type DevicePath,
  type DiagnosticsState,
} from "@/features/audio-devices/diagnostics";
import { useInputDeviceStore } from "@/features/audio-devices/stores/input-device-store";
import { useOutputDeviceStore } from "@/features/audio-devices/stores/output-device-store";
import type { AudioIoStateSnapshot } from "@/features/engine/types";
import { useConsoleStore } from "../../stores/console-store";

const counters = [
  ["Input", "input_dropped_frames", "input_underruns", "input_overloads", "input_stream_errors"],
  ["Program", null, null, "output_overloads", "output_stream_errors"],
  [
    "Monitor",
    "monitor_dropped_frames",
    "monitor_underflow_frames",
    "monitor_overloads",
    "monitor_stream_errors",
  ],
] as const;

function Queue({ device }: { device: DevicePath }) {
  const { queue } = device;
  if (!queue?.target || !queue.rate) {
    const direct = device.path === "Program" && device.status === "running";
    return (
      <span
        className="queue-readout"
        title={direct ? "Program reads from the mixer without an extra buffer. Device latency still applies." : undefined}
      >
        {direct ? "None added" : "—"}
      </span>
    );
  }
  const { frames, target, rate } = queue;
  const label =
    frames.toLocaleString() +
    " frames · target " +
    target.toLocaleString() +
    " (" +
    ((target * 1000) / rate).toFixed(1) +
    " ms)";
  return (
    <span className="queue-readout" title={label} aria-label={label}>
      {((frames * 1000) / rate).toFixed(1)} ms
      <span className="queue-track" aria-hidden="true">
        <i style={{ width: Math.min(100, (50 * frames) / target) + "%" }} />
      </span>
    </span>
  );
}

export function DeviceRows({ data }: { data: AudioIoStateSnapshot }) {
  const inputs = useInputDeviceStore((s) => s.devices);
  const outputs = useOutputDeviceStore((s) => s.devices);
  const open = useConsoleStore((s) => s.setActiveSetupTab);
  return (
    <div className="diagnostic-paths">
      <div className="path-heading" aria-hidden="true">
        <span>Device</span>
        <span>State</span>
        <span>Rate</span>
        <span>Buffer</span>
      </div>
      {devicePaths(data).map((device) => {
        const { path, rate } = device;
        const Icon =
          path === "Input"
            ? MicrophoneStageIcon
            : path === "Program"
              ? SpeakerHighIcon
              : HeadphonesIcon;
        const name = device.playback
          ? "Playback"
          : ((path === "Input" ? inputs : outputs).find((entry) => entry.id === device.id)?.name ??
            (device.id ? "Unavailable" : "Unassigned"));
        const status = pathStatus(device);
        const rateLabel = rate ? rate / 1000 + " kHz" : "—";
        const conversion = !rate ? "" : device.converts ? "Converting" : "Matched";
        const width =
          path === "Program"
            ? data.output_channels
            : path === "Monitor"
              ? data.monitor_channels
              : null;
        const layout = outputLayout(width);
        const description = [name, status, layout, rateLabel, conversion, device.error]
          .filter(Boolean)
          .join(" · ");
        return (
          <button
            key={path}
            type="button"
            className="diagnostic-device"
            data-device-path={path}
            aria-label={"Configure " + path}
            aria-description={description}
            title={description}
            onClick={() => open(path === "Input" ? "input" : "output")}
          >
            <span className="diagnostic-device-name">
              <Icon aria-hidden="true" />
              <span>
                <strong>{path}</strong>
                <small>{name}</small>
              </span>
            </span>
            <span className="path-state" data-state={status}>
              {status}
              {layout && <small data-mono={width === 1}>{layout}</small>}
            </span>
            <span className="path-clock">
              {rateLabel}
              <small>{conversion}</small>
            </span>
            <Queue device={device} />
            <CaretRightIcon aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}

export function Counters({
  data,
  state,
  history,
}: {
  data: AudioIoStateSnapshot;
  state: DiagnosticsState;
  history: () => void;
}) {
  const baseline = state.sinceMark ? state.mark?.sample : undefined;
  const hint = diagnosticHint(data, state);
  return (
    <>
      <table className="diagnostic-counts" aria-label={baseline ? "Since mark" : "Session totals"}>
        <thead>
          <tr>
            <th scope="col">Path</th>
            <th scope="col">
              Dropped<span> frames</span>
            </th>
            <th scope="col">Underruns</th>
            <th scope="col">Overloads</th>
            <th scope="col">
              <span>Stream </span>errors
            </th>
          </tr>
        </thead>
        <tbody>
          {counters.map(([path, ...fields]) => (
            <tr key={path}>
              <th scope="row">{path}</th>
              {fields.map((key, column) => {
                const count = key ? counterValue(data, key, baseline) : null;
                const title = !key
                  ? "Program has no extra buffer"
                  : (count?.toLocaleString() ?? "Unavailable");
                return (
                  <td
                    key={column}
                    data-counter={key}
                    data-warning={!!count}
                    data-long={count !== null && count >= 1_000_000}
                    title={title}
                    aria-label={title}
                  >
                    {compactCount(count)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <button
        className="diagnostic-hint"
        data-warning={!!hint}
        type="button"
        onClick={history}
        title={hint?.detail ?? "View device changes and interruptions"}
      >
        {hint ? <WarningIcon aria-hidden="true" /> : <CheckCircleIcon aria-hidden="true" />}
        <span>
          <strong>
            {hint?.title ?? (baseline ? "No new interruptions" : "No interruptions reported")}
            {hint?.at && <time> · {clockTime(hint.at)}</time>}
          </strong>
          <small>{hint?.detail ?? "Check device changes and recent events."}</small>
        </span>
        <CaretRightIcon aria-hidden="true" />
      </button>
    </>
  );
}
