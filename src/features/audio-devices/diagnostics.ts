import type { AudioIoStateSnapshot } from "@/features/engine/types";

type Snapshot = AudioIoStateSnapshot;
type Path = "Input" | "Program" | "Monitor";

export type DiagnosticEvent = {
  at: number;
  path: Path | "Check";
  message: string;
  kind: "fault" | "change" | "recovery" | "mark";
  existing?: boolean;
  counters?: Counter[];
};

export type DiagnosticsState = {
  sample?: Snapshot;
  sampledAt: number;
  unavailable: boolean;
  events: DiagnosticEvent[];
  mark?: { at: number; sample: Snapshot };
  sinceMark: boolean;
};

export const initialDiagnostics: DiagnosticsState = {
  events: [],
  sampledAt: 0,
  sinceMark: false,
  unavailable: false,
};

const counterLabels = {
  input_dropped_frames: "dropped frames",
  input_underruns: "underruns",
  input_partial_samples: "partial samples",
  input_overloads: "device overloads",
  input_stream_errors: "stream errors",
  output_overloads: "device overloads",
  output_stream_errors: "stream errors",
  monitor_dropped_frames: "dropped frames",
  // The monitor resets and re-primes immediately after a failed FIFO
  // read. The legacy IPC field counts one failed read per interruption.
  monitor_underflow_frames: "underruns",
  monitor_overloads: "device overloads",
  monitor_stream_errors: "stream errors",
};

export type Counter = keyof typeof counterLabels;
const fields = Object.keys(counterLabels) as Counter[];

export function counterValue(sample: Snapshot, key: Counter, base?: Snapshot) {
  const current = sample[key];
  if (!Number.isFinite(current) || current < 0) return null;
  const previous = base?.[key];
  if (previous === undefined || !Number.isFinite(previous) || previous > current) return current;
  return current - previous;
}

const largeNumber = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export function compactCount(value: number | null) {
  if (value === null) return "—";
  if (value < 100_000_000) return value.toLocaleString();
  return largeNumber.format(value);
}

export function clockTime(timestamp: number) {
  const time = new Date(timestamp);
  return [time.getHours(), time.getMinutes(), time.getSeconds()]
    .map((number) => String(number).padStart(2, "0"))
    .join(":");
}

export function devicePaths(data: Snapshot) {
  const programRunning =
    data.output_status === "running" &&
    !data.output_error &&
    data.selected_output_device_id != null;
  const playback = data.selected_input_device_id == null && data.input_status === "running";
  return [
    {
      path: "Input",
      id: data.selected_input_device_id,
      status: data.input_status,
      error: data.input_error,
      generation: data.input_generation,
      recoveredAt: data.input_last_recovered_at_epoch_ms,
      rate: data.input_sample_rate,
      converts: data.input_resampling_active,
      queue:
        !playback && programRunning && data.input_status === "running"
          ? {
              frames: data.input_buffered_frames,
              target: data.input_target_frames,
              primed: data.input_primed,
              rate: data.input_sample_rate,
            }
          : null,
      playback,
      waiting: false,
    },
    {
      path: "Program",
      id: data.selected_output_device_id,
      status: data.output_status,
      error: data.output_error,
      generation: data.output_generation,
      recoveredAt: data.output_last_recovered_at_epoch_ms,
      rate: data.output_sample_rate,
      converts: data.output_resampling_active,
      queue: null,
      playback: false,
      waiting: false,
    },
    {
      path: "Monitor",
      id: data.selected_monitor_device_id,
      status: data.monitor_status,
      error: data.monitor_error,
      generation: data.monitor_generation,
      recoveredAt: data.monitor_last_recovered_at_epoch_ms,
      rate: data.monitor_sample_rate,
      converts: data.monitor_resampling_active,
      queue:
        programRunning && data.monitor_status === "running"
          ? {
              frames: data.monitor_buffered_frames,
              target: data.monitor_target_frames,
              primed: data.monitor_primed,
              // Monitor is queued before the headset rate conversion.
              rate: data.engine_sample_rate,
            }
          : null,
      playback: false,
      waiting: !programRunning && data.selected_monitor_device_id != null,
    },
  ] as const;
}

export type DevicePath = ReturnType<typeof devicePaths>[number];

export function pathStatus(device: DevicePath) {
  if (device.error || device.status === "recovering") return "Recovering";
  if (device.waiting) return "Waiting";
  if (device.status === "starting") return "Starting";
  if (device.status === "stopped") return "Off";
  if (device.queue?.primed === false) return "Buffering";
  return "Running";
}

function counterPath(key: Counter): Path {
  if (key.startsWith("input_")) return "Input";
  if (key.startsWith("output_")) return "Program";
  return "Monitor";
}

// Only include operator-facing readings. The underlying snapshot can also
// contain hardware UIDs, personally named devices and raw driver errors.
export function soundcheckReport(
  state: DiagnosticsState,
  block: number | undefined,
  build: string,
) {
  const { sample, sampledAt, mark } = state;
  if (!sample || state.unavailable) return "Audio status unavailable";
  const stamp = (at: number) => new Date(at).toISOString().slice(0, 19).replace("T", " ");
  const widths = {
    Input: sample.input_channels,
    Program: sample.output_channels,
    Monitor: sample.monitor_channels,
  };
  const lines = [
    "Mxyzptlk · " + build,
    "Soundcheck · " + stamp(sampledAt) + " UTC",
    "Engine · " + sample.engine_sample_rate + " Hz · " + (block ?? "—") + " frames",
  ];
  if (mark) lines.push("Mark · " + stamp(mark.at) + " UTC");
  for (const device of devicePaths(sample)) {
    const { path, queue, rate, playback } = device;
    const width = widths[path];
    const parts = [path, pathStatus(device)];
    if (playback) parts.push("Playback");
    if (rate) parts.push(rate + " Hz", device.converts ? "Resampled" : "Matched");
    if (width) {
      parts.push(width + " ch");
      if (path !== "Input") parts.push(width === 1 ? "Mono sum" : "L/R 1–2");
    }
    lines.push("", parts.join(" · "));
    if (queue) {
      lines.push(
        "Buffer " + queue.frames + " / target " + queue.target + " frames at " + queue.rate + " Hz",
      );
    }
    for (const key of fields.filter((key) => counterPath(key) === path)) {
      const total = counterValue(sample, key) ?? "—";
      const delta = counterValue(sample, key, mark?.sample) ?? "—";
      lines.push(
        counterLabels[key] +
          " · " +
          total +
          " session" +
          (mark ? " · " + delta + " since mark" : ""),
      );
    }
  }
  if (state.events.length) lines.push("", "Recent observations · UTC · newest first");
  for (const event of state.events) {
    // Messages here are generated by the fixed event formatters below.
    lines.push([stamp(event.at), event.path, event.message].join(" · "));
  }
  return lines.join("\n");
}

function counterChanges(sample: Snapshot, previous: Snapshot | undefined, at: number) {
  const changes: Record<Path, Counter[]> = { Input: [], Program: [], Monitor: [] };
  for (const key of fields) {
    const amount = counterValue(sample, key, previous);
    if (!amount) continue;
    changes[counterPath(key)].push(key);
  }
  const events: DiagnosticEvent[] = [];
  for (const path of ["Input", "Program", "Monitor"] as const) {
    const counters = changes[path];
    if (!counters.length) continue;
    const messages = counters.map((key) => {
      const amount = counterValue(sample, key, previous) ?? 0;
      const label = counterLabels[key];
      const unit = amount === 1 ? label.slice(0, -1) : label;
      return (previous ? "+" : "") + amount.toLocaleString() + " " + unit;
    });
    events.push({
      at,
      path,
      counters,
      message: messages.join(" · ") + (previous ? "" : " at first check"),
      kind: "fault",
      existing: !previous,
    });
  }
  return events;
}

function deviceChanges(sample: Snapshot, previous: Snapshot | undefined, at: number) {
  const events: DiagnosticEvent[] = [];
  const before = previous && devicePaths(previous);
  for (const [index, current] of devicePaths(sample).entries()) {
    const prior = before?.[index];
    const { path, recoveredAt } = current;
    if (recoveredAt && recoveredAt !== prior?.recoveredAt) {
      events.push({ path, at: recoveredAt, kind: "recovery", message: "Device recovered" });
    }
    if (!prior && current.status === "recovering") {
      events.push({
        path,
        at,
        kind: "fault",
        message: "Waiting for the selected device",
        existing: true,
      });
    }
    if (
      !prior ||
      (current.status === prior.status &&
        current.id === prior.id &&
        // Each native retry gets a fresh callback token. One continuous
        // outage should occupy one history entry, even with many attempts.
        (current.status === "recovering" || current.generation === prior.generation))
    )
      continue;
    if (current.status === "recovering") {
      events.push({ path, at, kind: "fault", message: "Waiting for the selected device" });
    } else if (current.status === "running" && prior.status === "recovering" && recoveredAt) {
      continue;
    } else {
      let message: string;
      if (current.playback) message = "Switched to playback";
      else if (!current.id) message = "Disarmed";
      else if (prior.id && current.id !== prior.id) message = "Changed device";
      else if (current.generation !== prior.generation && current.id === prior.id)
        message = "Device restarted";
      else message = pathStatus(current);
      events.push({ path, at, kind: "change", message });
    }
  }
  return events;
}

export function observeDiagnostics(
  state: DiagnosticsState,
  sample: Snapshot,
  at: number,
): DiagnosticsState {
  // The device enumeration can finish after a newer status request triggered
  // by a user action. Never move the visible route or an interval backwards.
  const previous = state.sample;
  if (previous && previous.snapshot_sequence >= sample.snapshot_sequence) return state;
  const events = [...counterChanges(sample, previous, at), ...deviceChanges(sample, previous, at)];
  return {
    ...state,
    sample,
    sampledAt: at,
    unavailable: false,
    events: events.length
      ? [...events, ...state.events].sort((a, b) => b.at - a.at).slice(0, 24)
      : state.events,
  };
}

export function markDiagnostics(state: DiagnosticsState): DiagnosticsState {
  if (state.unavailable || !state.sample) return state;
  const at = state.sampledAt;
  const event: DiagnosticEvent = { at, path: "Check", kind: "mark", message: "New baseline" };
  return {
    ...state,
    mark: { at, sample: state.sample },
    events: [event, ...state.events].slice(0, 24),
    sinceMark: true,
  };
}

export function recentFault(state: DiagnosticsState) {
  return state.events.some(
    (event) =>
      event.kind === "fault" &&
      event.at > (state.mark?.at ?? 0) &&
      state.sampledAt - event.at < 12_000 &&
      !event.existing,
  );
}

const alertGroups = [
  {
    counters: ["input_partial_samples"],
    title: "Incomplete input samples",
    detail: "Check raw recording status and the input connection.",
  },
  {
    counters: ["output_stream_errors"],
    title: "Program stream error",
    detail: "Check the output connection and verify the feed at the receiving device.",
  },
  {
    counters: ["input_underruns", "input_dropped_frames", "input_stream_errors"],
    title: "Input interruptions",
    detail: "Check the USB connection and computer load. Mark a new interval after setup.",
  },
  {
    counters: ["monitor_underflow_frames", "monitor_dropped_frames", "monitor_stream_errors"],
    title: "Monitor interruptions",
    detail: "Check your headphones. These counters describe the monitor path only.",
  },
  {
    counters: ["input_overloads", "output_overloads", "monitor_overloads"],
    title: "Device overload",
    detail: "Listen for gaps and check CPU load. An overload can interrupt audio briefly.",
  },
] as const;

export function diagnosticHint(
  data: Snapshot,
  state: DiagnosticsState,
): { title: string; detail: string; at?: number } | null {
  const paths = devicePaths(data);
  const recovering = paths.find((d) => pathStatus(d) === "Recovering");
  if (recovering)
    return {
      title: recovering.path + " is recovering",
      detail: "Check the selected device and its cable. Recovery retries that same device.",
    };
  if (data.output_status !== "running")
    return {
      title: "Program is off",
      detail: "Choose Program to hear the mix. Raw recording can run independently.",
    };
  if (data.input_status !== "running")
    return {
      title: "Input is off",
      detail: "Choose an input device or open a recording.",
    };
  const mark = state.sinceMark ? state.mark : undefined;
  const get = (key: Counter) => counterValue(data, key, mark?.sample);
  // Startup totals can be large. Prefer the most recent measured change so
  // a later interruption on a different path still gets useful guidance.
  const alerts = alertGroups.filter(({ counters }) => counters.some(get));
  if (alerts.length) {
    for (const event of state.events) {
      if (event.existing || !event.counters || (mark && event.at <= mark.at)) continue;
      const alert = alerts.find(({ counters }) =>
        counters.some((key) => event.counters?.includes(key)),
      );
      if (alert) return { title: alert.title, detail: alert.detail, at: event.at };
    }
    return { title: alerts[0].title, detail: alerts[0].detail };
  }
  if (paths.some((d) => pathStatus(d) === "Buffering"))
    return {
      title: "Waiting for audio",
      detail: "Allow the buffer to fill. Check the selected devices if this continues.",
    };
  return null;
}
