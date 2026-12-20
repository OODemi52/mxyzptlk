import type { Processing, Tone } from "@/features/presets/model";
import type {
  AudioIoStateSnapshot,
  EngineStateSnapshot,
  InputDeviceInfo,
  OutputDeviceInfo,
  ProfileSummary,
  EffectKind,
  EffectSettings,
} from "@/features/engine/types";
import type { MeterView, SignalSnapshot } from "@/features/meter/types/meter";
import type { MuteGroupsSnapshot } from "@/features/mute-groups/types";
import type { UiRecoveryDiagnostics } from "@/types/ui-recovery";
import type {
  ExportStatus,
  PlaybackStatus,
  RecordingSession,
  RecordingStatus,
} from "@/features/recording/types";
import type {
  BusType,
  ChannelSource,
  LinkingSnapshot,
  RoutingSnapshot,
  SendTapPoint,
  StripColor,
  StripIcon,
  StripLabel,
  StripTarget,
} from "@/features/routing/types";

type SavedProfileArgs = { name: string; expectedUpdatedAtEpochMs?: number };

export interface CommandArgs {
  get_engine_state: null;
  get_signal_snapshot: null;
  get_routing_snapshot: null;
  get_linking_snapshot: null;
  get_mute_groups_snapshot: null;
  get_ui_recovery_diagnostics: null;
  report_ui_ready: null;
  acknowledge_ui_recovery: null;
  set_channel_gain_db: { channelIndex: number; gainDb: number };
  set_channel_input_gain_db: { channelIndex: number; gainDb: number };
  set_channel_solo: { channelIndex: number; solo: boolean };
  clear_solos: null;
  set_channel_mute: { channelIndex: number; muted: boolean };
  set_channel_pan: { channelIndex: number; pan: number };
  set_channel_polarity_inverted: { channelIndex: number; inverted: boolean };
  set_channel_eq_band_enabled: {
    channelIndex: number;
    bandIndex: number;
    enabled: boolean;
  };
  set_channel_eq_band_type: {
    channelIndex: number;
    bandIndex: number;
    bandType: "LowShelf" | "Peak" | "HighShelf" | "Notch" | "BandPass" | "LowPass" | "HighPass";
  };
  set_channel_eq_band_frequency_hz: {
    channelIndex: number;
    bandIndex: number;
    frequencyHz: number;
  };
  set_channel_eq_band_gain_db: {
    channelIndex: number;
    bandIndex: number;
    gainDb: number;
  };
  set_channel_eq_band_q: {
    channelIndex: number;
    bandIndex: number;
    q: number;
  };
  set_channel_compressor_enabled: { channelIndex: number; enabled: boolean };
  set_channel_compressor_threshold_db: {
    channelIndex: number;
    thresholdDb: number;
  };
  set_channel_compressor_ratio: { channelIndex: number; ratio: number };
  set_channel_compressor_attack_ms: { channelIndex: number; attackMs: number };
  set_channel_compressor_release_ms: {
    channelIndex: number;
    releaseMs: number;
  };
  set_channel_compressor_makeup_db: { channelIndex: number; makeupDb: number };
  set_channel_compressor_detector_mode: {
    channelIndex: number;
    detectorMode: "Peak" | "Rms";
  };
  set_channel_compressor_knee_db: { channelIndex: number; kneeDb: number };
  set_channel_compressor_sidechain_hpf_hz: {
    channelIndex: number;
    frequencyHz: number;
  };
  set_channel_expander_enabled: { channelIndex: number; enabled: boolean };
  set_channel_expander_threshold_db: {
    channelIndex: number;
    thresholdDb: number;
  };
  set_channel_expander_ratio: { channelIndex: number; ratio: number };
  set_channel_expander_attack_ms: { channelIndex: number; attackMs: number };
  set_channel_expander_hold_ms: { channelIndex: number; holdMs: number };
  set_channel_expander_release_ms: { channelIndex: number; releaseMs: number };
  set_channel_expander_range_db: { channelIndex: number; rangeDb: number };
  set_channel_expander_detector_mode: {
    channelIndex: number;
    detectorMode: "Peak" | "Rms";
  };
  set_channel_expander_sidechain_hpf_hz: {
    channelIndex: number;
    frequencyHz: number;
  };
  set_master_gain_db: { gainDb: number };
  set_master_mute: { muted: boolean };
  set_master_limiter_threshold_db: { thresholdDb: number };
  set_solo_mode: { mode: "pfl" | "afl" };
  set_monitor_gain_db: { gainDb: number };
  set_monitor_mute: { muted: boolean };
  set_bus_gain_db: { busIndex: number; gainDb: number };
  set_bus_mute: { busIndex: number; muted: boolean };
  set_bus_solo: { busIndex: number; solo: boolean };
  set_bus_pan: { busIndex: number; pan: number };
  set_bus_polarity_inverted: { busIndex: number; inverted: boolean };
  set_channel_linked: { channelIndex: number; linked: boolean };
  set_bus_linked: { busIndex: number; linked: boolean };
  set_mute_group_name: { groupIndex: number; name: string };
  set_mute_group_active: { groupIndex: number; active: boolean };
  set_mute_group_channel_member: {
    groupIndex: number;
    channelIndex: number;
    member: boolean;
  };
  set_mute_group_bus_member: {
    groupIndex: number;
    busIndex: number;
    member: boolean;
  };
  set_bus_compressor_enabled: { busIndex: number; enabled: boolean };
  set_bus_compressor_threshold_db: { busIndex: number; thresholdDb: number };
  set_bus_compressor_ratio: { busIndex: number; ratio: number };
  set_bus_compressor_attack_ms: { busIndex: number; attackMs: number };
  set_bus_compressor_release_ms: { busIndex: number; releaseMs: number };
  set_bus_compressor_makeup_db: { busIndex: number; makeupDb: number };
  set_bus_compressor_detector_mode: {
    busIndex: number;
    detectorMode: "Peak" | "Rms";
  };
  set_bus_compressor_knee_db: { busIndex: number; kneeDb: number };
  set_bus_compressor_sidechain_hpf_hz: {
    busIndex: number;
    frequencyHz: number;
  };
  set_bus_expander_enabled: { busIndex: number; enabled: boolean };
  set_bus_expander_threshold_db: { busIndex: number; thresholdDb: number };
  set_bus_expander_ratio: { busIndex: number; ratio: number };
  set_bus_expander_attack_ms: { busIndex: number; attackMs: number };
  set_bus_expander_hold_ms: { busIndex: number; holdMs: number };
  set_bus_expander_release_ms: { busIndex: number; releaseMs: number };
  set_bus_expander_range_db: { busIndex: number; rangeDb: number };
  set_bus_expander_detector_mode: {
    busIndex: number;
    detectorMode: "Peak" | "Rms";
  };
  set_bus_expander_sidechain_hpf_hz: { busIndex: number; frequencyHz: number };
  set_bus_eq_band_enabled: {
    busIndex: number;
    bandIndex: number;
    enabled: boolean;
  };
  set_bus_eq_band_type: {
    busIndex: number;
    bandIndex: number;
    bandType: "LowShelf" | "Peak" | "HighShelf" | "Notch" | "BandPass" | "LowPass" | "HighPass";
  };
  set_bus_eq_band_frequency_hz: {
    busIndex: number;
    bandIndex: number;
    frequencyHz: number;
  };
  set_bus_eq_band_gain_db: {
    busIndex: number;
    bandIndex: number;
    gainDb: number;
  };
  set_bus_eq_band_q: {
    busIndex: number;
    bandIndex: number;
    q: number;
  };
  set_rta_target: {
    kind: "none" | "channel" | "bus" | "master";
    index?: number;
  };
  set_meter_view: { view: MeterView };
  set_channel_source: { channelIndex: number; source: ChannelSource };
  apply_processing: { target: StripTarget; expected: Processing; change: Processing };
  apply_input_patch: { expectedSources: ChannelSource[]; sources: ChannelSource[] };
  set_channel_name: { channelIndex: number; name: string };
  set_channel_color: { channelIndex: number; color: StripColor };
  set_channel_icon: { channelIndex: number; icon: StripIcon };
  set_strip_label: { target: StripTarget; changes: Partial<StripLabel> };
  set_route_to_master: { channelIndex: number; toMaster: boolean };
  set_send_enabled: {
    channelIndex: number;
    busIndex: number;
    enabled: boolean;
  };
  set_send_tap_point: {
    channelIndex: number;
    busIndex: number;
    tapPoint: SendTapPoint;
  };
  set_send_level: { channelIndex: number; busIndex: number; level: number };
  set_bus_name: { busIndex: number; name: string };
  set_bus_color: { busIndex: number; color: StripColor };
  set_bus_icon: { busIndex: number; icon: StripIcon };
  set_bus_type: { busIndex: number; busType: BusType };
  set_bus_to_master: { busIndex: number; toMaster: boolean };
  list_input_devices: null;
  list_output_devices: null;
  get_audio_io_state: null;
  set_input_device: { deviceId: string };
  clear_input_device: null;
  set_output_device: { deviceId: string };
  clear_output_device: null;
  set_monitor_output_device: { deviceId: string };
  clear_monitor_output_device: null;
  list_profiles: null;
  save_profile: SavedProfileArgs & { createOnly?: boolean };
  load_profile: SavedProfileArgs;
  delete_profile: SavedProfileArgs;
  duplicate_profile: { source: ProfileSummary; name: string };
  rename_profile: { source: ProfileSummary; name: string };
  import_profile: { document: string; name: string | null };
  export_profile: SavedProfileArgs;
  open_profile_exports: null;
  get_log_dir: null;
  get_recording_status: null;
  start_recording: { name: string; folder: string | null };
  stop_recording: null;
  list_recording_sessions: { folder: string | null };
  recover_recording_session: { path: string };
  open_recording_session: { path: string };
  get_playback_status: null;
  open_recording_playback: { path: string };
  set_recording_playback: { playing: boolean };
  seek_recording_playback: {
    seconds: number;
    loopStartSeconds: number | null;
    loopEndSeconds: number | null;
  };
  set_playback_program: { enabled: boolean };
  return_to_live_input: null;
  save_recording_mix: null;
  get_export_status: null;
  export_recording_mix: null;
  cancel_recording_export: null;
  open_recording_export: { path: string };
  apply_effect_tone: { expected: EffectSettings; change: Omit<Tone, "kind"> };
  set_effect_settings: { effect: EffectSettings };
  prepare_effect_bus: { effect: EffectKind; busIndex: number };
}

export interface CommandReturn {
  get_engine_state: EngineStateSnapshot;
  get_signal_snapshot: SignalSnapshot;
  get_routing_snapshot: RoutingSnapshot;
  get_linking_snapshot: LinkingSnapshot;
  get_mute_groups_snapshot: MuteGroupsSnapshot;
  get_ui_recovery_diagnostics: UiRecoveryDiagnostics;
  report_ui_ready: UiRecoveryDiagnostics;
  acknowledge_ui_recovery: UiRecoveryDiagnostics;
  set_channel_gain_db: void;
  set_channel_input_gain_db: void;
  set_channel_solo: void;
  clear_solos: void;
  set_channel_mute: void;
  set_channel_pan: void;
  set_channel_polarity_inverted: void;
  set_channel_eq_band_enabled: void;
  set_channel_eq_band_type: void;
  set_channel_eq_band_frequency_hz: void;
  set_channel_eq_band_gain_db: void;
  set_channel_eq_band_q: void;
  set_channel_compressor_enabled: void;
  set_channel_compressor_threshold_db: void;
  set_channel_compressor_ratio: void;
  set_channel_compressor_attack_ms: void;
  set_channel_compressor_release_ms: void;
  set_channel_compressor_makeup_db: void;
  set_channel_compressor_detector_mode: void;
  set_channel_compressor_knee_db: void;
  set_channel_compressor_sidechain_hpf_hz: void;
  set_channel_expander_enabled: void;
  set_channel_expander_threshold_db: void;
  set_channel_expander_ratio: void;
  set_channel_expander_attack_ms: void;
  set_channel_expander_hold_ms: void;
  set_channel_expander_release_ms: void;
  set_channel_expander_range_db: void;
  set_channel_expander_detector_mode: void;
  set_channel_expander_sidechain_hpf_hz: void;
  set_master_gain_db: void;
  set_master_mute: void;
  set_master_limiter_threshold_db: void;
  set_solo_mode: void;
  set_monitor_gain_db: void;
  set_monitor_mute: void;
  set_bus_gain_db: void;
  set_bus_mute: void;
  set_bus_solo: void;
  set_bus_pan: void;
  set_bus_polarity_inverted: void;
  set_channel_linked: void;
  set_bus_linked: void;
  set_mute_group_name: void;
  set_mute_group_active: void;
  set_mute_group_channel_member: void;
  set_mute_group_bus_member: void;
  set_bus_compressor_enabled: void;
  set_bus_compressor_threshold_db: void;
  set_bus_compressor_ratio: void;
  set_bus_compressor_attack_ms: void;
  set_bus_compressor_release_ms: void;
  set_bus_compressor_makeup_db: void;
  set_bus_compressor_detector_mode: void;
  set_bus_compressor_knee_db: void;
  set_bus_compressor_sidechain_hpf_hz: void;
  set_bus_expander_enabled: void;
  set_bus_expander_threshold_db: void;
  set_bus_expander_ratio: void;
  set_bus_expander_attack_ms: void;
  set_bus_expander_hold_ms: void;
  set_bus_expander_release_ms: void;
  set_bus_expander_range_db: void;
  set_bus_expander_detector_mode: void;
  set_bus_expander_sidechain_hpf_hz: void;
  set_bus_eq_band_enabled: void;
  set_bus_eq_band_type: void;
  set_bus_eq_band_frequency_hz: void;
  set_bus_eq_band_gain_db: void;
  set_bus_eq_band_q: void;
  set_rta_target: void;
  set_meter_view: void;
  set_channel_source: void;
  apply_processing: void;
  apply_input_patch: void;
  set_channel_name: void;
  set_channel_color: void;
  set_channel_icon: void;
  set_strip_label: void;
  set_route_to_master: void;
  set_send_enabled: void;
  set_send_tap_point: void;
  set_send_level: void;
  set_bus_name: void;
  set_bus_color: void;
  set_bus_icon: void;
  set_bus_type: void;
  set_bus_to_master: void;
  list_input_devices: InputDeviceInfo[];
  list_output_devices: OutputDeviceInfo[];
  get_audio_io_state: AudioIoStateSnapshot;
  set_input_device: void;
  clear_input_device: void;
  set_output_device: void;
  clear_output_device: void;
  set_monitor_output_device: void;
  clear_monitor_output_device: void;
  list_profiles: ProfileSummary[];
  save_profile: void;
  load_profile: void;
  delete_profile: void;
  duplicate_profile: void;
  rename_profile: void;
  import_profile: string;
  export_profile: string;
  open_profile_exports: void;
  get_log_dir: string;
  get_recording_status: RecordingStatus;
  start_recording: RecordingStatus;
  stop_recording: RecordingStatus;
  list_recording_sessions: RecordingSession[];
  recover_recording_session: RecordingSession;
  open_recording_session: void;
  get_playback_status: PlaybackStatus;
  open_recording_playback: PlaybackStatus;
  set_recording_playback: PlaybackStatus;
  seek_recording_playback: PlaybackStatus;
  set_playback_program: PlaybackStatus;
  return_to_live_input: PlaybackStatus;
  save_recording_mix: void;
  get_export_status: ExportStatus;
  export_recording_mix: ExportStatus;
  cancel_recording_export: ExportStatus;
  open_recording_export: void;
  apply_effect_tone: void;
  set_effect_settings: void;
  prepare_effect_bus: void;
}
