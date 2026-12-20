import { invokeTauri } from "./_client";

export const getUiRecoveryDiagnostics = () =>
  invokeTauri("get_ui_recovery_diagnostics", null);

export const reportUiReady = () => invokeTauri("report_ui_ready", null);

export const acknowledgeUiRecovery = () =>
  invokeTauri("acknowledge_ui_recovery", null);
