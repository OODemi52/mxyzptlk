import { WarningIcon, XIcon } from "@phosphor-icons/react/dist/ssr";
import { useState } from "react";

import { menuRef } from "@/components/ui/actions/menu";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { useFaderBankStore } from "@/features/fader-bank/stores/fader-bank-store";
import { setInputDevice, setMonitorOutputDevice, setOutputDevice } from "@/services/api/devices";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useAudioIoState } from "../hooks/use-audio-io-state";
import { isProgramOutputRunning } from "../audio-state";
import { recentFault } from "../diagnostics";
import { useDiagnosticsStore } from "../stores/diagnostics-store";
import { usePlaybackStatus } from "@/features/recording/hooks/use-playback-status";

type Issue = {
  key: "input" | "program" | "monitor";
  label: string;
  deviceId: string | null;
  detail: string;
};

function showSetup(tab: "engine" | "input" | "output") {
  useFaderBankStore.getState().setExpanded(false);
  useConsoleStore.setState({ activeMode: null, activeTab: "setup", activeSetupTab: tab });
}

export function AudioHealthNotice() {
  const { data, refetch, error } = useAudioIoState();
  const meterStale = useEngineStore((s) => s.signalStale);
  const unavailable = useDiagnosticsStore((s) => s.unavailable);
  const warning = useDiagnosticsStore(recentFault);
  const { data: playback } = usePlaybackStatus();
  const [retrying, setRetrying] = useState<string | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [startupReviewed, setStartupReviewed] = useState(false);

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

  if (!data || error || unavailable)
    return error || unavailable ? (
      <div className="notice warning" role="status">
        Audio status unavailable
        <button type="button" onClick={() => void refetch()}>
          Retry
        </button>
      </div>
    ) : (
      <span className="text-ink-muted">Checking audio paths…</span>
    );
  if (
    data.startup_warning &&
    !startupReviewed &&
    !playback?.active &&
    !data.selected_input_device_id &&
    !data.selected_output_device_id &&
    !data.selected_monitor_device_id
  ) {
    return (
      <div className="notice warning" role="alert">
        <WarningIcon size={14} weight="fill" aria-hidden="true" />
        <span
          className="truncate"
          title={`${data.startup_warning}. Check the mix and routing before selecting devices in Setup.`}
        >
          {data.startup_warning}
        </span>
        <button
          type="button"
          onClick={() => {
            useFaderBankStore.getState().setExpanded(false);
            useConsoleStore.setState({
              activeMode: null,
              activeTab: "library",
              activeLibraryTab: "profiles",
            });
            setStartupReviewed(true);
          }}
        >
          Review profiles
        </button>
        <button
          type="button"
          data-keep-bank
          aria-label="Dismiss startup warning"
          onClick={() => setStartupReviewed(true)}
        >
          <XIcon size={13} />
        </button>
      </div>
    );
  }
  if (!issues.length) {
    return (
      <div className="audio-ready">
        {meterStale ? (
          <div className="notice warning" role="alert">
            <WarningIcon size={14} weight="fill" aria-hidden="true" />
            <span className="truncate">Meters unavailable · Audio may still be running</span>
          </div>
        ) : (
          <>
            <span>
              {playback?.active ? "Playback input" : `${data.input_channels ?? 0} inputs`}
            </span>
            <span>Program running</span>
            {data.selected_monitor_device_id !== null && <span>Monitor running</span>}
          </>
        )}
        <button
          className="sample-rate-link"
          ref={menuRef(() => ({
            title: "Audio paths",
            items: [
              { label: "Audio diagnostics", run: () => showSetup("engine") },
              { label: "Configure Input", run: () => showSetup("input") },
              { label: "Configure outputs", run: () => showSetup("output") },
            ],
          }))}
          type="button"
          data-warning={warning}
          title={warning ? "New audio interruption · Open diagnostics" : "Open audio diagnostics"}
          aria-label="Open audio diagnostics"
          aria-description={warning ? "New audio interruption" : undefined}
          onClick={() => showSetup("engine")}
        >
          {data.engine_sample_rate / 1000} kHz
          {warning ? (
            <WarningIcon weight="fill" size={14} aria-hidden="true" />
          ) : (
            <b aria-hidden="true">›</b>
          )}
        </button>
      </div>
    );
  }
  const retry = async (issue: Issue) => {
    if (!issue.deviceId) {
      showSetup(issue.key === "input" ? "input" : "output");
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
