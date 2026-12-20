use tauri::State;

use mxyzptlk_audio_engine::EqBandType;

use crate::{app_state::AppState, services};

#[tauri::command]
pub fn set_channel_eq_band_enabled(
    state: State<'_, AppState>,
    channel_index: usize,
    band_index: usize,
    enabled: bool,
) -> Result<(), String> {
    services::eq::set_channel_eq_band_enabled(state.inner(), channel_index, band_index, enabled)
}

#[tauri::command]
pub fn set_channel_eq_band_type(
    state: State<'_, AppState>,
    channel_index: usize,
    band_index: usize,
    band_type: EqBandType,
) -> Result<(), String> {
    services::eq::set_channel_eq_band_type(state.inner(), channel_index, band_index, band_type)
}

#[tauri::command]
pub fn set_channel_eq_band_frequency_hz(
    state: State<'_, AppState>,
    channel_index: usize,
    band_index: usize,
    frequency_hz: f32,
) -> Result<(), String> {
    services::eq::set_channel_eq_band_frequency_hz(
        state.inner(),
        channel_index,
        band_index,
        frequency_hz,
    )
}

#[tauri::command]
pub fn set_channel_eq_band_gain_db(
    state: State<'_, AppState>,
    channel_index: usize,
    band_index: usize,
    gain_db: f32,
) -> Result<(), String> {
    services::eq::set_channel_eq_band_gain_db(state.inner(), channel_index, band_index, gain_db)
}

#[tauri::command]
pub fn set_channel_eq_band_q(
    state: State<'_, AppState>,
    channel_index: usize,
    band_index: usize,
    q: f32,
) -> Result<(), String> {
    services::eq::set_channel_eq_band_q(state.inner(), channel_index, band_index, q)
}

#[tauri::command]
pub fn set_bus_eq_band_enabled(
    state: State<'_, AppState>,
    bus_index: usize,
    band_index: usize,
    enabled: bool,
) -> Result<(), String> {
    services::eq::set_bus_eq_band_enabled(state.inner(), bus_index, band_index, enabled)
}

#[tauri::command]
pub fn set_bus_eq_band_type(
    state: State<'_, AppState>,
    bus_index: usize,
    band_index: usize,
    band_type: EqBandType,
) -> Result<(), String> {
    services::eq::set_bus_eq_band_type(state.inner(), bus_index, band_index, band_type)
}

#[tauri::command]
pub fn set_bus_eq_band_frequency_hz(
    state: State<'_, AppState>,
    bus_index: usize,
    band_index: usize,
    frequency_hz: f32,
) -> Result<(), String> {
    services::eq::set_bus_eq_band_frequency_hz(state.inner(), bus_index, band_index, frequency_hz)
}

#[tauri::command]
pub fn set_bus_eq_band_gain_db(
    state: State<'_, AppState>,
    bus_index: usize,
    band_index: usize,
    gain_db: f32,
) -> Result<(), String> {
    services::eq::set_bus_eq_band_gain_db(state.inner(), bus_index, band_index, gain_db)
}

#[tauri::command]
pub fn set_bus_eq_band_q(
    state: State<'_, AppState>,
    bus_index: usize,
    band_index: usize,
    q: f32,
) -> Result<(), String> {
    services::eq::set_bus_eq_band_q(state.inner(), bus_index, band_index, q)
}
