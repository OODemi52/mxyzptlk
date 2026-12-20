use tauri::State;

use mxyzptlk_audio_engine::{EngineStateSnapshot, RtaTargetKind, SignalSnapshot};

use crate::{app_state::AppState, services};

#[tauri::command]
pub fn get_engine_state(state: State<'_, AppState>) -> EngineStateSnapshot {
    services::engine::get_engine_state(state.inner())
}

#[tauri::command]
pub fn get_signal_snapshot(state: State<'_, AppState>) -> SignalSnapshot {
    services::engine::get_signal_snapshot(state.inner())
}

#[tauri::command]
pub fn set_rta_target(
    state: State<'_, AppState>,
    kind: RtaTargetKind,
    index: Option<u32>,
) -> Result<(), String> {
    services::engine::set_rta_target(state.inner(), kind, index)
}
