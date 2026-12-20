import { Button } from "@heroui/react";
import { useState } from "react";

import { setInputDevice, setMonitorOutputDevice, setOutputDevice } from "@/services/api/devices";
import type { AudioDeviceStatus, AudioIoStateSnapshot } from "@/features/engine/types";
import { useAudioIoState } from "../hooks/use-audio-io-state";
import { isProgramOutputRunning, outputLayout } from "../audio-state";

type AudioPath = "input" | "program" | "monitor";

const labels: Record<AudioDeviceStatus, string> = {
  stopped: "Stopped",
  starting: "Starting",
  running: "Running",
  recovering: "Recovering",
};

const statusClass: Record<AudioDeviceStatus, string> = {
  stopped: "text-zinc-400",
  starting: "text-amber-300",
  running: "text-emerald-300",
  recovering: "text-amber-300",
};

function pathValues(state: AudioIoStateSnapshot, path: AudioPath) {
  if (path === "input") {
    return {
      title: "Mixer Input",
      deviceId: state.selected_input_device_id,
      status: state.input_status,
      error: state.input_error,
      sampleRate: state.input_sample_rate,
      resampling: state.input_resampling_active,
      retryAttempt: state.input_retry_attempt,
      details: [
        ["Dropped frames", state.input_dropped_frames],
        ["Underruns", state.input_underruns],
        ["Partial samples", state.input_partial_samples],
        ["Overloads", state.input_overloads],
        ["Stream errors", state.input_stream_errors],
      ] as const,
    };
  }
  if (path === "program") {
    return {
      title: "Program Output",
      deviceId: state.selected_output_device_id,
      status: state.output_status,
      error: state.output_error,
      sampleRate: state.output_sample_rate,
      resampling: state.output_resampling_active,
      retryAttempt: state.output_retry_attempt,
      details: [
        ["Overloads", state.output_overloads],
        ["Stream errors", state.output_stream_errors],
      ] as const,
    };
  }
  return {
    title: "Monitor Output",
    deviceId: state.selected_monitor_device_id,
    status: state.monitor_status,
    error: state.monitor_error,
    sampleRate: state.monitor_sample_rate,
    resampling: state.monitor_resampling_active,
    retryAttempt: state.monitor_retry_attempt,
    details: [
      ["Dropped frames", state.monitor_dropped_frames],
      ["Underruns", state.monitor_underflow_frames],
      ["Overloads", state.monitor_overloads],
      ["Stream errors", state.monitor_stream_errors],
    ] as const,
  };
}

export function AudioPathStatus({ path }: { path: AudioPath }) {
  const { data, isLoading, refetch } = useAudioIoState();
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  if (!data) {
    return (
      <div className="rounded-lg border border-zinc-800 bg-zinc-950/45 p-2 text-xs text-ink-muted">
        {isLoading ? "Checking audio path…" : "Audio path status unavailable."}
      </div>
    );
  }

  const values = pathValues(data, path);
  const width =
    path === "input" ? null : path === "program" ? data.output_channels : data.monitor_channels;
  const layout = outputLayout(width);
  const isArmed = values.deviceId !== null;
  const playback = path === "input" && !isArmed && values.status === "running";
  const monitorWaiting = path === "monitor" && isArmed && !isProgramOutputRunning(data);
  const canRetry =
    isArmed && !monitorWaiting && (values.status !== "running" || values.error !== null);

  const retry = async () => {
    if (!values.deviceId) {
      return;
    }
    setRetrying(true);
    setRetryError(null);
    try {
      if (path === "input") {
        await setInputDevice(values.deviceId);
      } else if (path === "program") {
        await setOutputDevice(values.deviceId);
      } else {
        await setMonitorOutputDevice(values.deviceId);
      }
      await refetch();
    } catch (error) {
      setRetryError(error instanceof Error ? error.message : String(error));
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-950/45 p-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-ink-muted">
            {values.title}
          </div>
          <div
            className={`text-xs font-semibold ${monitorWaiting ? "text-amber-300" : statusClass[values.status]}`}
          >
            {monitorWaiting
              ? "Waiting — silent"
              : playback
                ? "Playback"
                : isArmed
                  ? labels[values.status]
                  : "Not armed"}
            {values.retryAttempt > 0 ? ` · retry ${values.retryAttempt}` : ""}
          </div>
        </div>
        {canRetry ? (
          <Button size="sm" variant="outline" isDisabled={retrying} onPress={() => void retry()}>
            {retrying ? "Retrying…" : "Retry now"}
          </Button>
        ) : null}
      </div>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[0.65rem] text-ink-muted">
        {!!layout && (
          <span className={width === 1 ? "text-amber-300" : undefined}>
            {layout}
            {width === 1 ? " · L + R" : width && width > 2 ? " of " + width : ""}
          </span>
        )}
        <span>{values.sampleRate ? `${values.sampleRate / 1000} kHz` : "No device rate"}</span>
        {values.sampleRate && (
          <span>{values.resampling ? "Rate conversion active" : "Engine rate matched"}</span>
        )}
        {values.details.map(([label, value]) => (
          <span key={label} className={value > 0 ? "text-amber-300" : undefined}>
            {label} · {value?.toLocaleString() ?? "—"}
          </span>
        ))}
      </div>
      {values.error || retryError ? (
        <p className="mt-2 break-words text-xs text-red-300">{retryError ?? values.error}</p>
      ) : null}
      {monitorWaiting ? (
        <p className="mt-2 text-xs text-amber-200/80">
          Program Output must be running before monitor audio can flow.
        </p>
      ) : null}
    </div>
  );
}
