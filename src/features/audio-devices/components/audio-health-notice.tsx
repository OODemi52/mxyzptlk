import { WarningIcon, XIcon } from "@phosphor-icons/react/dist/ssr";
import { useState } from "react";

import { useConsoleStore } from "@/features/console/stores/console-store";
import { setInputDevice, setMonitorOutputDevice, setOutputDevice } from "@/services/api/devices";
import { useAudioIoState } from "../hooks/use-audio-io-state";
import { isProgramOutputRunning } from "../audio-state";
import { usePlaybackStatus } from "@/features/recording/hooks/use-playback-status";

type Issue = {
  key: "input" | "program" | "monitor";
  label: string;
  deviceId: string | null;
  detail: string;
};

export function AudioHealthNotice() {
  const { data, refetch, error } = useAudioIoState();
  const { data: playback } = usePlaybackStatus();
  const setActiveTab = useConsoleStore((store) => store.setActiveTab);
  const setActiveSetupTab = useConsoleStore((store) => store.setActiveSetupTab);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);

  const issues: Issue[] = [];
  if (data) {
    const programRunning = isProgramOutputRunning(data);
    if (!playback?.active && data.selected_input_device_id === null) {
      issues.push({
        key: "input",
        label: "Mixer input",
        deviceId: null,
        detail: "not armed",
      });
    } else if (!playback?.active && (data.input_status !== "running" || data.input_error)) {
      issues.push({
        key: "input",
        label: "Mixer input",
        deviceId: data.selected_input_device_id,
        detail: data.input_error ?? data.input_status,
      });
    }
    if (data.selected_output_device_id === null) {
      issues.push({
        key: "program",
        label: "Program output",
        deviceId: null,
        detail: "not armed",
      });
    } else if (data.output_status !== "running" || data.output_error) {
      issues.push({
        key: "program",
        label: "Program output",
        deviceId: data.selected_output_device_id,
        detail: data.output_error ?? data.output_status,
      });
    }
    if (data.selected_monitor_device_id !== null && !programRunning) {
      issues.push({
        key: "monitor",
        label: "Monitor output",
        deviceId: null,
        detail: "waiting for program",
      });
    } else if (
      data.selected_monitor_device_id !== null &&
      (data.monitor_status !== "running" || data.monitor_error)
    ) {
      issues.push({
        key: "monitor",
        label: "Monitor output",
        deviceId: data.selected_monitor_device_id,
        detail: data.monitor_error ?? data.monitor_status,
      });
    }
  }

  const issueSignature = issues
    .map((issue) => `${issue.key}:${issue.deviceId ?? "none"}:${issue.detail}`)
    .join("|");

  if (!data)
    return error ? (
      <div className="notice warning" role="status">
        Audio status unavailable
        <button type="button" onClick={() => void refetch()}>
          Retry
        </button>
      </div>
    ) : (
      <span className="text-ink-muted">Checking audio paths…</span>
    );
  if (!issues.length) {
    return (
      <div className="audio-ready">
        <span>{playback?.active ? "Playback input" : `${data.input_channels ?? 0} inputs`}</span>
        <span>Program running</span>
        {data.selected_monitor_device_id !== null && <span>Monitor running</span>}
        <button
          className="sample-rate-link"
          type="button"
          title="Open audio diagnostics"
          aria-label="Open audio diagnostics"
          onClick={() =>
            useConsoleStore.setState({
              activeMode: null,
              activeTab: "setup",
              activeSetupTab: "engine",
            })
          }
        >
          {data.engine_sample_rate / 1000} kHz <b aria-hidden="true">›</b>
        </button>
      </div>
    );
  }
  const retry = async (issue: Issue) => {
    if (!issue.deviceId) {
      setActiveSetupTab(issue.key === "input" ? "input" : "output");
      setActiveTab("setup");
      return;
    }
    setRetrying(issue.key);
    setRetryError(null);
    try {
      if (issue.key === "input") {
        await setInputDevice(issue.deviceId);
      } else if (issue.key === "program") {
        await setOutputDevice(issue.deviceId);
      } else {
        await setMonitorOutputDevice(issue.deviceId);
      }
      await refetch();
    } catch (error) {
      setRetryError(error instanceof Error ? error.message : String(error));
    } finally {
      setRetrying(null);
    }
  };

  return (
    <AudioWarnings
      key={issueSignature}
      issues={issues}
      onRetry={retry}
      retrying={retrying}
      retryError={retryError}
    />
  );
}

function AudioWarnings({
  issues,
  onRetry,
  retrying,
  retryError,
}: {
  issues: Issue[];
  onRetry: (issue: Issue) => Promise<void>;
  retrying: string | null;
  retryError: string | null;
}) {
  const [collapsed, setCollapsed] = useState(false);
  if (collapsed) {
    return (
      <div className="notice warning">
        <button type="button" onClick={() => setCollapsed(false)}>
          <WarningIcon size={14} /> {issues.length} audio{" "}
          {issues.length === 1 ? "warning" : "warnings"}
        </button>
      </div>
    );
  }

  return (
    <div role="status" className="notice warning">
      <WarningIcon size={14} weight="fill" />
      {issues.map((issue) => (
        <div className="audio-issue" key={issue.key}>
          <span className="truncate" title={`${issue.label} · ${issue.detail}`}>
            {issue.label} · {issue.detail}
          </span>
          <button
            type="button"
            disabled={retrying !== null}
            onClick={() => void onRetry(issue)}
            aria-label={`${issue.deviceId === null ? "Set up" : "Retry"} ${issue.label}`}
          >
            {issue.deviceId === null ? "Setup" : retrying === issue.key ? "Retrying…" : "Retry"}
          </button>
        </div>
      ))}
      {retryError && (
        <span className="truncate text-red-300" title={retryError}>
          {retryError}
        </span>
      )}
      <button
        type="button"
        disabled={retrying !== null}
        aria-label="Dismiss audio path warning"
        onClick={() => setCollapsed(true)}
      >
        <XIcon size={13} />
      </button>
    </div>
  );
}
