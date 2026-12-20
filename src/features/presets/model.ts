import type {
  BusSnapshot,
  CompressorDetectorMode,
  EffectKind,
  Effects,
  EqBandSnapshot,
  EqBandType,
} from "@/features/engine/types";
import type { ChannelSource, StripTarget } from "@/features/routing/types";

type Detector = {
  enabled: boolean;
  detector_mode: CompressorDetectorMode;
  threshold_db: number;
  ratio: number;
  attack_ms: number;
  release_ms: number;
  sidechain_hpf_hz: number;
};
export type Processing = {
  gate?: Detector & { hold_ms: number; range_db: number };
  dynamics?: Detector & { makeup_db: number; knee_db: number };
  eq?: EqBandSnapshot[];
};
export const stages = ["gate", "dynamics", "eq"] as const;
export type Stage = keyof Processing;
export type Scope = "all" | Stage;
export const titles = { all: "Processing", gate: "Gate", dynamics: "Dynamics", eq: "EQ" };
export type PresetContext =
  | { kind: "strip"; target: StripTarget; scope: Scope }
  | { kind: "effect"; effect: EffectKind }
  | { kind: "inputs" };

export type Tone = {
  [K in EffectKind]: {
    kind: "effect";
    effect: K;
    settings: Omit<Effects[K], "enabled" | "bus_index" | "return_gain_db">;
  };
}[EffectKind];

export type PresetData =
  { kind: "strip"; settings: Processing } | Tone | { kind: "inputs"; sources: ChannelSource[] };
export type Preset = { name: string; data: PresetData };
export type SavedPreset = Preset & { savedAt: number };

const defaultTypes: EqBandType[] = ["HighPass", "LowShelf", "Peak", "Peak", "HighShelf", "LowPass"];
export const defaults: Required<Processing> = {
  gate: {
    enabled: false,
    detector_mode: "Peak",
    threshold_db: -45,
    ratio: 2,
    attack_ms: 5,
    hold_ms: 40,
    release_ms: 160,
    range_db: 40,
    sidechain_hpf_hz: 80,
  },
  dynamics: {
    enabled: false,
    detector_mode: "Peak",
    threshold_db: -18,
    ratio: 4,
    attack_ms: 10,
    release_ms: 120,
    makeup_db: 0,
    knee_db: 0,
    sidechain_hpf_hz: 80,
  },
  eq: [100, 80, 400, 2000, 8000, 18000].map((frequency_hz, i) => ({
    enabled: false,
    band_type: defaultTypes[i],
    frequency_hz,
    gain_db: 0,
    q: 1,
  })),
};

// Build from a whitelist. Never serialize the strip or an FX slot wholesale.
export function captureProcessing(s: BusSnapshot): Required<Processing> {
  return {
    gate: {
      enabled: s.expander_enabled,
      detector_mode: s.expander_detector_mode,
      threshold_db: s.expander_threshold_db,
      ratio: s.expander_ratio,
      attack_ms: s.expander_attack_ms,
      hold_ms: s.expander_hold_ms,
      release_ms: s.expander_release_ms,
      range_db: s.expander_range_db,
      sidechain_hpf_hz: s.expander_sidechain_hpf_hz,
    },
    dynamics: {
      enabled: s.compressor_enabled,
      detector_mode: s.compressor_detector_mode,
      threshold_db: s.compressor_threshold_db,
      ratio: s.compressor_ratio,
      attack_ms: s.compressor_attack_ms,
      release_ms: s.compressor_release_ms,
      makeup_db: s.compressor_makeup_db,
      knee_db: s.compressor_knee_db,
      sidechain_hpf_hz: s.compressor_sidechain_hpf_hz,
    },
    eq: s.eq_bands.map(({ enabled, band_type, frequency_hz, gain_db, q }) => ({
      enabled,
      band_type,
      frequency_hz,
      gain_db,
      q,
    })),
  };
}

export function captureTone(fx: Effects, effect: EffectKind): Tone {
  if (effect === "reverb") {
    const { decay_seconds, damping } = fx.reverb;
    return { kind: "effect", effect, settings: { decay_seconds, damping } };
  }
  if (effect === "delay") {
    const { time_ms, feedback, width } = fx.delay;
    return { kind: "effect", effect, settings: { time_ms, feedback, width } };
  }
  const { rate_hz, depth_ms, width } = fx.chorus;
  return { kind: "effect", effect, settings: { rate_hz, depth_ms, width } };
}

export function selectStages(src: Processing, selection: readonly Stage[]): Processing {
  const picked: Processing = {};
  if (selection.includes("gate") && src.gate) picked.gate = { ...src.gate };
  if (selection.includes("dynamics") && src.dynamics) picked.dynamics = { ...src.dynamics };
  if (selection.includes("eq") && src.eq) picked.eq = src.eq.map((b) => ({ ...b }));
  return picked;
}

export function forContext(data: PresetData, ctx: PresetContext): PresetData | null {
  if (data.kind === "strip" && ctx.kind === "strip") {
    const settings = selectStages(data.settings, ctx.scope === "all" ? stages : [ctx.scope]);
    return Object.keys(settings).length ? { kind: "strip", settings } : null;
  }
  if (data.kind === "effect" && ctx.kind === "effect" && ctx.effect === data.effect) return data;
  return data.kind === "inputs" && ctx.kind === "inputs" ? data : null;
}

export function scopeName(data: PresetData) {
  switch (data.kind) {
    case "strip":
      return stages
        .filter((k) => data.settings[k])
        .map((k) => titles[k])
        .join(" · ");
    case "inputs":
      return data.sources.length + " inputs";
    case "effect":
      return data.effect[0].toUpperCase() + data.effect.slice(1);
  }
}

function record(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function between(n: unknown, min: number, max: number): n is number {
  return typeof n === "number" && n >= min && n <= max;
}
function only(v: Record<string, unknown>, keys: string[]) {
  return Object.keys(v).every((k) => keys.includes(k));
}
function validDetector(v: unknown, gate: boolean) {
  const schema = gate ? defaults.gate : defaults.dynamics;
  return (
    record(v) &&
    only(v, Object.keys(schema)) &&
    typeof v.enabled === "boolean" &&
    (v.detector_mode === "Peak" || v.detector_mode === "Rms") &&
    between(v.threshold_db, gate ? -80 : -60, 0) &&
    between(v.ratio, 1, 20) &&
    between(v.attack_ms, 0.1, 200) &&
    between(v.release_ms, 5, gate ? 1500 : 1000) &&
    between(v.sidechain_hpf_hz, 0, 400) &&
    (gate
      ? between(v.hold_ms, 0, 500) && between(v.range_db, 0, 80)
      : between(v.makeup_db, -12, 24) && between(v.knee_db, 0, 24))
  );
}
function validBand(v: unknown) {
  return (
    record(v) &&
    only(v, Object.keys(defaults.eq[0])) &&
    typeof v.enabled === "boolean" &&
    typeof v.band_type === "string" &&
    [...defaultTypes, "Notch", "BandPass"].includes(v.band_type) &&
    between(v.frequency_hz, 20, 22000) &&
    between(v.gain_db, -20, 20) &&
    between(v.q, 0.3, 10)
  );
}

// Treat local storage as untrusted, including future app versions. The native
// commands repeat validation at the audio engine boundary.
export function validData(v: unknown): v is PresetData {
  if (!record(v)) return false;
  if (v.kind === "inputs") {
    const src = v.sources;
    return (
      only(v, ["kind", "sources"]) &&
      Array.isArray(src) &&
      between(src.length, 1, 32) &&
      src.every(
        (s) =>
          record(s) &&
          ((s.kind === "off" && only(s, ["kind"])) ||
            (s.kind === "input_channel" &&
              only(s, ["kind", "channel_index"]) &&
              Number.isInteger(s.channel_index) &&
              between(s.channel_index, 0, src.length - 1))),
      )
    );
  }
  const s = v.settings;
  if (!record(s)) return false;
  if (v.kind === "strip") {
    return (
      only(v, ["kind", "settings"]) &&
      only(s, Object.keys(defaults)) &&
      Object.keys(s).length > 0 &&
      (!("gate" in s) || validDetector(s.gate, true)) &&
      (!("dynamics" in s) || validDetector(s.dynamics, false)) &&
      (!("eq" in s) || (Array.isArray(s.eq) && s.eq.length === 6 && s.eq.every(validBand)))
    );
  }
  if (v.kind !== "effect" || !only(v, ["kind", "effect", "settings"])) return false;
  switch (v.effect) {
    case "reverb":
      return (
        only(s, ["decay_seconds", "damping"]) &&
        between(s.decay_seconds, 0.2, 8) &&
        between(s.damping, 0, 1)
      );
    case "delay":
      return (
        only(s, ["time_ms", "feedback", "width"]) &&
        between(s.time_ms, 50, 1000) &&
        between(s.feedback, 0, 0.65) &&
        between(s.width, 0, 1)
      );
    case "chorus":
      return (
        only(s, ["rate_hz", "depth_ms", "width"]) &&
        between(s.rate_hz, 0.1, 3) &&
        between(s.depth_ms, 0.5, 6) &&
        between(s.width, 0, 1)
      );
    default:
      return false;
  }
}

export function validName(name: unknown): name is string {
  return (
    typeof name === "string" &&
    name.trim().length > 0 &&
    name === name.trim() &&
    name.length <= 56 &&
    !Array.from(name).some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
  );
}

export function parsePresets(raw: string | null): SavedPreset[] {
  if (raw === null) return [];
  const list: unknown = JSON.parse(raw);
  if (
    !Array.isArray(list) ||
    list.some(
      (v) =>
        !record(v) || !validName(v.name) || !Number.isSafeInteger(v.savedAt) || !validData(v.data),
    )
  ) {
    throw new Error("Cannot read these presets.");
  }
  return list;
}

export function sameName(a: string, b: string) {
  return a.normalize().toLowerCase() === b.normalize().toLowerCase();
}
