use mxyzptlk_audio_engine::SoloMode;
use tauri::State;

use crate::{app_state::AppState, services};

#[tauri::command]
pub fn set_channel_gain_db(
    state: State<'_, AppState>,
    channel_index: usize,
    gain_db: f32,
) -> Result<(), String> {
    services::mixer::set_channel_gain_db(state.inner(), channel_index, gain_db)
}

#[tauri::command]
pub fn set_channel_input_gain_db(
    state: State<'_, AppState>,
    channel_index: usize,
    gain_db: f32,
) -> Result<(), String> {
    services::mixer::set_channel_input_gain_db(state.inner(), channel_index, gain_db)
}

#[tauri::command]
pub fn set_channel_solo(
    state: State<'_, AppState>,
    channel_index: usize,
    solo: bool,
) -> Result<(), String> {
    services::mixer::set_channel_solo(state.inner(), channel_index, solo)
}

#[tauri::command]
pub fn clear_solos(state: State<'_, AppState>) -> Result<(), String> {
    services::mixer::clear_solos(state.inner())
}

#[tauri::command]
pub fn set_solo_mode(state: State<'_, AppState>, mode: SoloMode) -> Result<(), String> {
    services::mixer::set_solo_mode(state.inner(), mode)
}

#[tauri::command]
pub fn set_monitor_gain_db(state: State<'_, AppState>, gain_db: f32) -> Result<(), String> {
    services::mixer::set_monitor_gain_db(state.inner(), gain_db)
}

#[tauri::command]
pub fn set_monitor_mute(state: State<'_, AppState>, muted: bool) -> Result<(), String> {
    services::mixer::set_monitor_mute(state.inner(), muted)
}

#[tauri::command]
pub fn set_channel_mute(
    state: State<'_, AppState>,
    channel_index: usize,
    muted: bool,
) -> Result<(), String> {
    services::mixer::set_channel_mute(state.inner(), channel_index, muted)
}

#[tauri::command]
pub fn set_channel_pan(
    state: State<'_, AppState>,
    channel_index: usize,
    pan: f32,
) -> Result<(), String> {
    services::mixer::set_channel_pan(state.inner(), channel_index, pan)
}

#[tauri::command]
pub fn set_channel_polarity_inverted(
    state: State<'_, AppState>,
    channel_index: usize,
    inverted: bool,
) -> Result<(), String> {
    services::mixer::set_channel_polarity_inverted(state.inner(), channel_index, inverted)
}

#[tauri::command]
pub fn set_master_gain_db(state: State<'_, AppState>, gain_db: f32) -> Result<(), String> {
    services::mixer::set_master_gain_db(state.inner(), gain_db)
}

#[tauri::command]
pub fn set_master_mute(state: State<'_, AppState>, muted: bool) -> Result<(), String> {
    services::mixer::set_master_mute(state.inner(), muted)
}

#[tauri::command]
pub fn set_master_limiter_threshold_db(
    state: State<'_, AppState>,
    threshold_db: f32,
) -> Result<(), String> {
    services::mixer::set_master_limiter_threshold_db(state.inner(), threshold_db)
}

#[tauri::command]
pub fn set_bus_gain_db(
    state: State<'_, AppState>,
    bus_index: usize,
    gain_db: f32,
) -> Result<(), String> {
    services::mixer::set_bus_gain_db(state.inner(), bus_index, gain_db)
}

#[tauri::command]
pub fn set_bus_mute(
    state: State<'_, AppState>,
    bus_index: usize,
    muted: bool,
) -> Result<(), String> {
    services::mixer::set_bus_mute(state.inner(), bus_index, muted)
}

#[tauri::command]
pub fn set_bus_solo(
    state: State<'_, AppState>,
    bus_index: usize,
    solo: bool,
) -> Result<(), String> {
    services::mixer::set_bus_solo(state.inner(), bus_index, solo)
}

#[tauri::command]
pub fn set_bus_pan(state: State<'_, AppState>, bus_index: usize, pan: f32) -> Result<(), String> {
    services::mixer::set_bus_pan(state.inner(), bus_index, pan)
}

#[tauri::command]
pub fn set_bus_polarity_inverted(
    state: State<'_, AppState>,
    bus_index: usize,
    inverted: bool,
) -> Result<(), String> {
    services::mixer::set_bus_polarity_inverted(state.inner(), bus_index, inverted)
}
