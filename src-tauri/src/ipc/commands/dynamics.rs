use tauri::State;

use mxyzptlk_audio_engine::CompressorDetectorMode;

use crate::{app_state::AppState, services};

#[tauri::command]
pub fn set_channel_compressor_enabled(
    state: State<'_, AppState>,
    channel_index: usize,
    enabled: bool,
) -> Result<(), String> {
    services::dynamics::set_channel_compressor_enabled(state.inner(), channel_index, enabled)
}

#[tauri::command]
pub fn set_channel_compressor_threshold_db(
    state: State<'_, AppState>,
    channel_index: usize,
    threshold_db: f32,
) -> Result<(), String> {
    services::dynamics::set_channel_compressor_threshold_db(
        state.inner(),
        channel_index,
        threshold_db,
    )
}

#[tauri::command]
pub fn set_channel_compressor_ratio(
    state: State<'_, AppState>,
    channel_index: usize,
    ratio: f32,
) -> Result<(), String> {
    services::dynamics::set_channel_compressor_ratio(state.inner(), channel_index, ratio)
}

#[tauri::command]
pub fn set_channel_compressor_attack_ms(
    state: State<'_, AppState>,
    channel_index: usize,
    attack_ms: f32,
) -> Result<(), String> {
    services::dynamics::set_channel_compressor_attack_ms(state.inner(), channel_index, attack_ms)
}

#[tauri::command]
pub fn set_channel_compressor_release_ms(
    state: State<'_, AppState>,
    channel_index: usize,
    release_ms: f32,
) -> Result<(), String> {
    services::dynamics::set_channel_compressor_release_ms(state.inner(), channel_index, release_ms)
}

#[tauri::command]
pub fn set_channel_compressor_makeup_db(
    state: State<'_, AppState>,
    channel_index: usize,
    makeup_db: f32,
) -> Result<(), String> {
    services::dynamics::set_channel_compressor_makeup_db(state.inner(), channel_index, makeup_db)
}

#[tauri::command]
pub fn set_channel_compressor_detector_mode(
    state: State<'_, AppState>,
    channel_index: usize,
    detector_mode: CompressorDetectorMode,
) -> Result<(), String> {
    services::dynamics::set_channel_compressor_detector_mode(
        state.inner(),
        channel_index,
        detector_mode,
    )
}

#[tauri::command]
pub fn set_channel_compressor_knee_db(
    state: State<'_, AppState>,
    channel_index: usize,
    knee_db: f32,
) -> Result<(), String> {
    services::dynamics::set_channel_compressor_knee_db(state.inner(), channel_index, knee_db)
}

#[tauri::command]
pub fn set_channel_compressor_sidechain_hpf_hz(
    state: State<'_, AppState>,
    channel_index: usize,
    frequency_hz: f32,
) -> Result<(), String> {
    services::dynamics::set_channel_compressor_sidechain_hpf_hz(
        state.inner(),
        channel_index,
        frequency_hz,
    )
}

#[tauri::command]
pub fn set_channel_expander_enabled(
    state: State<'_, AppState>,
    channel_index: usize,
    enabled: bool,
) -> Result<(), String> {
    services::dynamics::set_channel_expander_enabled(state.inner(), channel_index, enabled)
}

#[tauri::command]
pub fn set_channel_expander_threshold_db(
    state: State<'_, AppState>,
    channel_index: usize,
    threshold_db: f32,
) -> Result<(), String> {
    services::dynamics::set_channel_expander_threshold_db(
        state.inner(),
        channel_index,
        threshold_db,
    )
}

#[tauri::command]
pub fn set_channel_expander_ratio(
    state: State<'_, AppState>,
    channel_index: usize,
    ratio: f32,
) -> Result<(), String> {
    services::dynamics::set_channel_expander_ratio(state.inner(), channel_index, ratio)
}

#[tauri::command]
pub fn set_channel_expander_attack_ms(
    state: State<'_, AppState>,
    channel_index: usize,
    attack_ms: f32,
) -> Result<(), String> {
    services::dynamics::set_channel_expander_attack_ms(state.inner(), channel_index, attack_ms)
}

#[tauri::command]
pub fn set_channel_expander_hold_ms(
    state: State<'_, AppState>,
    channel_index: usize,
    hold_ms: f32,
) -> Result<(), String> {
    services::dynamics::set_channel_expander_hold_ms(state.inner(), channel_index, hold_ms)
}

#[tauri::command]
pub fn set_channel_expander_release_ms(
    state: State<'_, AppState>,
    channel_index: usize,
    release_ms: f32,
) -> Result<(), String> {
    services::dynamics::set_channel_expander_release_ms(state.inner(), channel_index, release_ms)
}

#[tauri::command]
pub fn set_channel_expander_range_db(
    state: State<'_, AppState>,
    channel_index: usize,
    range_db: f32,
) -> Result<(), String> {
    services::dynamics::set_channel_expander_range_db(state.inner(), channel_index, range_db)
}

#[tauri::command]
pub fn set_channel_expander_detector_mode(
    state: State<'_, AppState>,
    channel_index: usize,
    detector_mode: CompressorDetectorMode,
) -> Result<(), String> {
    services::dynamics::set_channel_expander_detector_mode(
        state.inner(),
        channel_index,
        detector_mode,
    )
}

#[tauri::command]
pub fn set_channel_expander_sidechain_hpf_hz(
    state: State<'_, AppState>,
    channel_index: usize,
    frequency_hz: f32,
) -> Result<(), String> {
    services::dynamics::set_channel_expander_sidechain_hpf_hz(
        state.inner(),
        channel_index,
        frequency_hz,
    )
}

#[tauri::command]
pub fn set_bus_compressor_enabled(
    state: State<'_, AppState>,
    bus_index: usize,
    enabled: bool,
) -> Result<(), String> {
    services::dynamics::set_bus_compressor_enabled(state.inner(), bus_index, enabled)
}

#[tauri::command]
pub fn set_bus_compressor_threshold_db(
    state: State<'_, AppState>,
    bus_index: usize,
    threshold_db: f32,
) -> Result<(), String> {
    services::dynamics::set_bus_compressor_threshold_db(state.inner(), bus_index, threshold_db)
}

#[tauri::command]
pub fn set_bus_compressor_ratio(
    state: State<'_, AppState>,
    bus_index: usize,
    ratio: f32,
) -> Result<(), String> {
    services::dynamics::set_bus_compressor_ratio(state.inner(), bus_index, ratio)
}

#[tauri::command]
pub fn set_bus_compressor_attack_ms(
    state: State<'_, AppState>,
    bus_index: usize,
    attack_ms: f32,
) -> Result<(), String> {
    services::dynamics::set_bus_compressor_attack_ms(state.inner(), bus_index, attack_ms)
}

#[tauri::command]
pub fn set_bus_compressor_release_ms(
    state: State<'_, AppState>,
    bus_index: usize,
    release_ms: f32,
) -> Result<(), String> {
    services::dynamics::set_bus_compressor_release_ms(state.inner(), bus_index, release_ms)
}

#[tauri::command]
pub fn set_bus_compressor_makeup_db(
    state: State<'_, AppState>,
    bus_index: usize,
    makeup_db: f32,
) -> Result<(), String> {
    services::dynamics::set_bus_compressor_makeup_db(state.inner(), bus_index, makeup_db)
}

#[tauri::command]
pub fn set_bus_compressor_detector_mode(
    state: State<'_, AppState>,
    bus_index: usize,
    detector_mode: CompressorDetectorMode,
) -> Result<(), String> {
    services::dynamics::set_bus_compressor_detector_mode(state.inner(), bus_index, detector_mode)
}

#[tauri::command]
pub fn set_bus_compressor_knee_db(
    state: State<'_, AppState>,
    bus_index: usize,
    knee_db: f32,
) -> Result<(), String> {
    services::dynamics::set_bus_compressor_knee_db(state.inner(), bus_index, knee_db)
}

#[tauri::command]
pub fn set_bus_compressor_sidechain_hpf_hz(
    state: State<'_, AppState>,
    bus_index: usize,
    frequency_hz: f32,
) -> Result<(), String> {
    services::dynamics::set_bus_compressor_sidechain_hpf_hz(state.inner(), bus_index, frequency_hz)
}

#[tauri::command]
pub fn set_bus_expander_enabled(
    state: State<'_, AppState>,
    bus_index: usize,
    enabled: bool,
) -> Result<(), String> {
    services::dynamics::set_bus_expander_enabled(state.inner(), bus_index, enabled)
}

#[tauri::command]
pub fn set_bus_expander_threshold_db(
    state: State<'_, AppState>,
    bus_index: usize,
    threshold_db: f32,
) -> Result<(), String> {
    services::dynamics::set_bus_expander_threshold_db(state.inner(), bus_index, threshold_db)
}

#[tauri::command]
pub fn set_bus_expander_ratio(
    state: State<'_, AppState>,
    bus_index: usize,
    ratio: f32,
) -> Result<(), String> {
    services::dynamics::set_bus_expander_ratio(state.inner(), bus_index, ratio)
}

#[tauri::command]
pub fn set_bus_expander_attack_ms(
    state: State<'_, AppState>,
    bus_index: usize,
    attack_ms: f32,
) -> Result<(), String> {
    services::dynamics::set_bus_expander_attack_ms(state.inner(), bus_index, attack_ms)
}

#[tauri::command]
pub fn set_bus_expander_hold_ms(
    state: State<'_, AppState>,
    bus_index: usize,
    hold_ms: f32,
) -> Result<(), String> {
    services::dynamics::set_bus_expander_hold_ms(state.inner(), bus_index, hold_ms)
}

#[tauri::command]
pub fn set_bus_expander_release_ms(
    state: State<'_, AppState>,
    bus_index: usize,
    release_ms: f32,
) -> Result<(), String> {
    services::dynamics::set_bus_expander_release_ms(state.inner(), bus_index, release_ms)
}

#[tauri::command]
pub fn set_bus_expander_range_db(
    state: State<'_, AppState>,
    bus_index: usize,
    range_db: f32,
) -> Result<(), String> {
    services::dynamics::set_bus_expander_range_db(state.inner(), bus_index, range_db)
}

#[tauri::command]
pub fn set_bus_expander_detector_mode(
    state: State<'_, AppState>,
    bus_index: usize,
    detector_mode: CompressorDetectorMode,
) -> Result<(), String> {
    services::dynamics::set_bus_expander_detector_mode(state.inner(), bus_index, detector_mode)
}

#[tauri::command]
pub fn set_bus_expander_sidechain_hpf_hz(
    state: State<'_, AppState>,
    bus_index: usize,
    frequency_hz: f32,
) -> Result<(), String> {
    services::dynamics::set_bus_expander_sidechain_hpf_hz(state.inner(), bus_index, frequency_hz)
}
