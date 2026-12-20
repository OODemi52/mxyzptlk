export type UiRecoveryDiagnostics = {
  webview_termination_count: number;
  automatic_reload_attempt_count: number;
  automatic_reload_suppressed_count: number;
  ui_ready_count: number;
  recovery_pending: boolean;
  notice_pending: boolean;
  last_termination_epoch_ms: number | null;
  last_reload_attempt_epoch_ms: number | null;
  last_ui_ready_epoch_ms: number | null;
  last_recovery_duration_ms: number | null;
  last_reload_error: string | null;
  last_webview_label: string | null;
  last_url: string | null;
};
