export type LevelReading = {
  peak: number;
  rms: number;
};

export type StereoLevelReading = {
  left: LevelReading;
  right: LevelReading;
};

export type LevelSnapshot = {
  channels: LevelReading[];
  post_fader_channels: LevelReading[];
  buses: LevelReading[];
  master: StereoLevelReading;
};

export type InputStatusSnapshot = {
  connected: boolean;
  channels: number;
};

export type LimiterReductionSnapshot = {
  master_reduction_db: number;
};

export type CompressorReductionSnapshot = {
  channels: number[];
  buses: number[];
};

export type ExpanderReductionSnapshot = {
  channels: number[];
  buses: number[];
};

export type SignalSnapshot = {
  details?: MeterDetails;
  levels: LevelSnapshot;
  limiter: LimiterReductionSnapshot;
  compressor: CompressorReductionSnapshot;
  expander: ExpanderReductionSnapshot;
  input: InputStatusSnapshot;
  rta: RtaSnapshot;
};

/** Extra peaks are measured and transferred only while their page is visible. */
export type MeterDetails =
  | { kind: "io"; inputs: number[]; program: [number, number]; monitor: [number, number] }
  | { kind: "fx"; reverb: [number, number]; delay: [number, number]; chorus: [number, number] };

export type MeterView = "off" | MeterDetails["kind"];

export type RtaTarget = {
  kind: "none" | "channel" | "bus" | "master";
  index: number;
};

export type RtaSnapshot = {
  target: RtaTarget;
  bins: number[];
};

export type MeterZone = "ok" | "warn" | "clip";

export type MeterPalette = {
  ok: { fill: string; glow: string };
  warn: { fill: string; glow: string };
  clip: { fill: string; glow: string };
  muted: string;
  unlit: string;
};

export type MeterLabel = {
  db: number;
  label: string;
};

export type MeterExtraLabel = {
  row: number;
  label: string;
};
