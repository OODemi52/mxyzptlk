use crate::app_state::AppState;
use crate::logging;
use crate::persistence;
use crate::services;
use mxyzptlk_audio_engine::EngineConfiguration;

const ENGINE_SAMPLE_RATE: u32 = 48_000;
const ENGINE_BLOCK_SIZE: usize = 256;
const ENGINE_CHANNEL_COUNT: usize = 32;
const ENGINE_BUS_COUNT: usize = 16;

fn initialize_logging(app_handle: &tauri::AppHandle) {
    if let Ok(guard) = logging::init(app_handle) {
        std::mem::forget(guard);
    }
}

fn log_runtime_environment(app_handle: &tauri::AppHandle) {
    let webview_version = tauri::webview_version().unwrap_or_else(|error| {
        tracing::warn!(%error, "Failed to read the system WebView version");
        "unavailable".to_string()
    });

    tracing::info!(
        app_version = %app_handle.package_info().version,
        tauri_version = tauri::VERSION,
        webview_version = %webview_version,
        target_arch = std::env::consts::ARCH,
        target_os = std::env::consts::OS,
        "Runtime environment"
    );
}

fn build_engine_configuration() -> EngineConfiguration {
    EngineConfiguration {
        sample_rate: ENGINE_SAMPLE_RATE,
        block_size: ENGINE_BLOCK_SIZE,
        channel_count: ENGINE_CHANNEL_COUNT,
        bus_count: ENGINE_BUS_COUNT,
    }
}

pub fn initialize_runtime(app_handle: &tauri::AppHandle) -> AppState {
    initialize_logging(app_handle);
    log_runtime_environment(app_handle);

    let persistence_path = persistence::state_file_path(app_handle).unwrap_or_else(|error| {
        tracing::warn!(%error, "Falling back to local persistence file path");
        std::path::PathBuf::from("state-v1.json")
    });
    if let Err(error) = persistence::migrate_legacy_app_state(&persistence_path) {
        tracing::warn!(%error, "Failed to copy state from the legacy application identity");
    }
    let persisted_state = persistence::load_or_default(&persistence_path);
    let selected_input_device = persisted_state.selected_input_device_id.clone();
    let selected_output_device = persisted_state.selected_output_device_id.clone();
    let selected_monitor_device = persisted_state.selected_monitor_device_id.clone();

    let config = build_engine_configuration();
    let app_state = AppState::new(config, persistence_path, persisted_state);

    if let Err(error) = services::persistence::restore_last_session(&app_state) {
        tracing::warn!(%error, "Failed to restore the last mixer session");
    }

    if let Some(device_id) = selected_output_device {
        if let Err(error) = services::devices::set_output_device(&app_state, device_id) {
            tracing::warn!(%error, "Failed to restore selected output; recovery will continue");
        }
    } else {
        tracing::info!("No output selected; program output remains safely unarmed");
    }

    if let Some(device_id) = selected_monitor_device {
        if let Err(error) = services::devices::set_monitor_output_device(&app_state, device_id) {
            tracing::warn!(%error, "Failed to restore monitor output; recovery will continue");
        }
    }

    if let Some(device_id) = selected_input_device {
        if let Err(error) = services::devices::set_input_device(&app_state, device_id.clone()) {
            tracing::warn!(%device_id, %error, "Failed to restore saved input; recovery will continue");
        }
    }

    app_state
}
