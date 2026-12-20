export type RecordingStatus = {
  recording: boolean;
  finishing: boolean;
  session_path: string | null;
  name: string | null;
  sample_rate: number;
  channels: number;
  frames: number;
  error: string | null;
  default_folder: string;
};

export type RecordingSessionState = "recording" | "complete" | "failed" | "interrupted";

export type RecordingSession = {
  path: string;
  name: string;
  created_at_epoch_ms: number;
  sample_rate: number;
  channels: number;
  frames: number;
  state: RecordingSessionState;
  recovered: boolean;
  error: string | null;
};

export type PlaybackStatus = {
  active: boolean;
  playing: boolean;
  program_enabled: boolean;
  session_path: string | null;
  name: string | null;
  position_seconds: number;
  duration_seconds: number;
  loop_start_seconds: number | null;
  loop_end_seconds: number | null;
  underflow_frames: number;
  error: string | null;
};

export type ExportStatus = {
  exporting: boolean;
  cancelling: boolean;
  complete: boolean;
  cancelled: boolean;
  session_path: string | null;
  output_path: string | null;
  sample_rate: number;
  frames: number;
  total_frames: number;
  files: number;
  error: string | null;
};
