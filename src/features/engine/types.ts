export type EngineConfiguration = {
  sample_rate: number;
  block_size: number;
  channel_count: number;
  bus_count: number;
};

export type ChannelSnapshot = {
  input_gain_db: number;
  gain_db: number;
  muted: boolean;
  solo: boolean;
  pan: number;
  polarity_inverted: boolean;
  compressor_enabled: boolean;
  compressor_threshold_db: number;
  compressor_ratio: number;
  compressor_attack_ms: number;
  compressor_release_ms: number;
  compressor_makeup_db: number;
  compressor_detector_mode: CompressorDetectorMode;
  compressor_knee_db: number;
  compressor_sidechain_hpf_hz: number;
  expander_enabled: boolean;
  expander_threshold_db: number;
  expander_ratio: number;
  expander_attack_ms: number;
  expander_hold_ms: number;
  expander_release_ms: number;
  expander_range_db: number;
  expander_detector_mode: CompressorDetectorMode;
  expander_sidechain_hpf_hz: number;
  eq_bands: EqBandSnapshot[];
};

export type BusSnapshot = {
  gain_db: number;
  muted: boolean;
  solo: boolean;
  pan: number;
  polarity_inverted: boolean;
  compressor_enabled: boolean;
  compressor_threshold_db: number;
  compressor_ratio: number;
  compressor_attack_ms: number;
  compressor_release_ms: number;
  compressor_makeup_db: number;
  compressor_detector_mode: CompressorDetectorMode;
  compressor_knee_db: number;
  compressor_sidechain_hpf_hz: number;
  expander_enabled: boolean;
  expander_threshold_db: number;
  expander_ratio: number;
  expander_attack_ms: number;
  expander_hold_ms: number;
  expander_release_ms: number;
  expander_range_db: number;
  expander_detector_mode: CompressorDetectorMode;
  expander_sidechain_hpf_hz: number;
  eq_bands: EqBandSnapshot[];
};

export type CompressorDetectorMode = "Peak" | "Rms";

export type SoloMode = "pfl" | "afl";

export type EqBandType =
  "LowShelf" | "Peak" | "HighShelf" | "Notch" | "BandPass" | "LowPass" | "HighPass";

export type EqBandSnapshot = {
  enabled: boolean;
  band_type: EqBandType;
  frequency_hz: number;
  gain_db: number;
  q: number;
};

export type ReverbSnapshot = {
  enabled: boolean;
  bus_index: number;
  decay_seconds: number;
  damping: number;
  return_gain_db: number;
};

export type DelaySnapshot = {
  enabled: boolean;
  bus_index: number;
  time_ms: number;
  feedback: number;
  width: number;
  return_gain_db: number;
};

export type ChorusSnapshot = {
  enabled: boolean;
  bus_index: number;
  rate_hz: number;
  depth_ms: number;
  width: number;
  return_gain_db: number;
};

export type Effects = { reverb: ReverbSnapshot; delay: DelaySnapshot; chorus: ChorusSnapshot };
export type EffectKind = keyof Effects;
export type EffectSettings = {
  [K in EffectKind]: { kind: K; settings: Effects[K] };
}[EffectKind];

export type EngineStateSnapshot = Effects & {
  configuration: EngineConfiguration;
  channels: ChannelSnapshot[];
  buses: BusSnapshot[];
  master_gain_db: number;
  master_muted: boolean;
  master_limiter_threshold_db: number;
  solo_mode: SoloMode;
  monitor_gain_db: number;
  monitor_muted: boolean;
};

export type InputDeviceInfo = {
  id: string;
  name: string;
  is_default: boolean;
};

export type OutputDeviceInfo = {
  id: string;
  name: string;
  is_default: boolean;
};

export type AudioDeviceStatus = "stopped" | "starting" | "running" | "recovering";

export type AudioIoStateSnapshot = {
  engine_sample_rate: number;
  snapshot_sequence: number;
  startup_warning?: string | null;
  selected_input_device_id: string | null;
  input_sample_rate: number | null;
  input_channels: number | null;
  input_resampling_active: boolean;
  input_status: AudioDeviceStatus;
  input_error: string | null;
  input_retry_attempt: number;
  input_generation: number;
  input_last_recovered_at_epoch_ms: number | null;
  input_dropped_frames: number;
  input_buffered_frames: number;
  input_target_frames: number;
  input_primed: boolean;
  input_underruns: number;
  input_partial_samples: number;
  input_overloads: number;
  input_stream_errors: number;
  selected_output_device_id: string | null;
  output_sample_rate: number | null;
  output_channels: number | null;
  output_resampling_active: boolean;
  output_status: AudioDeviceStatus;
  output_error: string | null;
  output_retry_attempt: number;
  output_generation: number;
  output_last_recovered_at_epoch_ms: number | null;
  output_overloads: number;
  output_stream_errors: number;
  selected_monitor_device_id: string | null;
  monitor_sample_rate: number | null;
  monitor_channels: number | null;
  monitor_resampling_active: boolean;
  monitor_status: AudioDeviceStatus;
  monitor_error: string | null;
  monitor_retry_attempt: number;
  monitor_generation: number;
  monitor_last_recovered_at_epoch_ms: number | null;
  monitor_buffered_frames: number;
  monitor_target_frames: number;
  monitor_primed: boolean;
  monitor_overloads: number;
  monitor_stream_errors: number;
  monitor_dropped_frames: number;
  monitor_underflow_frames: number;
};

export type ProfileSummary = {
  name: string;
  updated_at_epoch_ms: number;
};
