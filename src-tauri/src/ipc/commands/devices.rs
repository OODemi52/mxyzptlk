use tauri::{AppHandle, Manager, State};

use crate::app_state::AppState;
use crate::audio_io::input::InputDeviceInfo;
use crate::audio_io::output::OutputDeviceInfo;
use crate::audio_io::AudioIoState;
use crate::services;

#[tauri::command]
pub async fn list_input_devices() -> Result<Vec<InputDeviceInfo>, String> {
    tauri::async_runtime::spawn_blocking(services::devices::list_input_devices)
        .await
        .map_err(|_| "failed to list input devices".to_string())?
}

#[tauri::command]
pub async fn list_output_devices() -> Result<Vec<OutputDeviceInfo>, String> {
    tauri::async_runtime::spawn_blocking(services::devices::list_output_devices)
        .await
        .map_err(|_| "failed to list output devices".to_string())?
}

#[tauri::command]
pub fn get_audio_io_state(state: State<'_, AppState>) -> Result<AudioIoState, String> {
    services::devices::get_audio_io_state(state.inner())
}

// Opening, closing and persisting devices can block on CoreAudio or disk.
// The service layer serializes input changes and both output changes.
async fn change_device(
    app: AppHandle,
    change: impl FnOnce(&AppState) -> Result<(), String> + Send + 'static,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || change(app.state::<AppState>().inner()))
        .await
        .map_err(|error| format!("Audio device change failed: {error}"))?
}

#[tauri::command]
pub async fn set_input_device(app: AppHandle, device_id: String) -> Result<(), String> {
    change_device(app, move |state| {
        services::devices::set_input_device(state, device_id)
    })
    .await
}

#[tauri::command]
pub async fn clear_input_device(app: AppHandle) -> Result<(), String> {
    change_device(app, services::devices::clear_input_device).await
}

#[tauri::command]
pub async fn set_output_device(app: AppHandle, device_id: String) -> Result<(), String> {
    change_device(app, move |state| {
        services::devices::set_output_device(state, device_id)
    })
    .await
}

#[tauri::command]
pub async fn clear_output_device(app: AppHandle) -> Result<(), String> {
    change_device(app, services::devices::clear_output_device).await
}

#[tauri::command]
pub async fn set_monitor_output_device(app: AppHandle, device_id: String) -> Result<(), String> {
    change_device(app, move |state| {
        services::devices::set_monitor_output_device(state, device_id)
    })
    .await
}

#[tauri::command]
pub async fn clear_monitor_output_device(app: AppHandle) -> Result<(), String> {
    change_device(app, services::devices::clear_monitor_output_device).await
}
