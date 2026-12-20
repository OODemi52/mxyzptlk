use crate::app_state::AppState;
use crate::logging;
use crate::persistence;
use crate::services;
use mxyzptlk_audio_engine::EngineConfiguration;
use std::path::PathBuf;

#[cfg(test)]
mod tests;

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

/// Complete recovery before any stream can start or the autosaver can run.
fn prepare_runtime(path: PathBuf, local_fallback: bool) -> AppState {
    let migrated = match persistence::migrate_legacy_app_state(&path) {
        Ok(true) => Some("Older mix restored · devices off"),
        Ok(false) => None,
        Err(error) => {
            tracing::warn!(%error, "Failed to copy state from the legacy application identity");
            Some("Older mix unavailable · devices off")
        }
    };
    let mut state = AppState::new(build_engine_configuration(), path, Default::default());
    let (mut saved, recovery) = persistence::load_for_startup(&state.persistence_path, |profile| {
        services::persistence::validate_profile(&state, profile)
    });
    let mut warning = recovery
        .or(migrated)
        .or_else(|| local_fallback.then_some("Settings folder unavailable · devices off"));
    if warning.is_some() {
        saved.disarm_devices();
    }
    *state.persisted_state.get_mut().expect("new state lock") = saved;
    let restored = match services::persistence::restore_last_session(&state) {
        Ok(restored) => restored,
        Err(error) => {
            // Even an unexpected error between validation and application
            // must never let a default mix reach the saved Program output.
            tracing::warn!(%error, "Failed to apply the last mixer session");
            persistence::quarantine_invalid_file(&state.persistence_path);
            state
                .persisted_state
                .get_mut()
                .expect("new state lock")
                .disarm_devices();
            warning = Some("Mix unavailable · outputs muted");
            false
        }
    };
    if let Some(message) = warning {
        if !restored {
            state.engine.parameters.master().set_muted(true);
            state.engine.parameters.monitor().set_muted(true);
            if let Err(error) = services::persistence::save_active_profile(&state) {
                tracing::warn!(%error, "Failed to persist muted recovery mix");
            }
        }
        tracing::warn!(%message, "Review the mix before arming devices");
        state
            .audio_io_state
            .lock()
            .expect("new audio state lock")
            .startup_warning = Some(message.into());
    }
    state
}

pub fn initialize_runtime(app_handle: &tauri::AppHandle) -> AppState {
    initialize_logging(app_handle);
    log_runtime_environment(app_handle);

    let app_state = match persistence::state_file_path(app_handle) {
        Ok(path) => prepare_runtime(path, false),
        Err(error) => {
            tracing::warn!(%error, "Falling back to local persistence file path");
            prepare_runtime(PathBuf::from("state-v1.json"), true)
        }
    };
    let (selected_input_device, selected_output_device, selected_monitor_device) = {
        let saved = app_state.persisted_state.lock().expect("new state lock");
        (
            saved.selected_input_device_id.clone(),
            saved.selected_output_device_id.clone(),
            saved.selected_monitor_device_id.clone(),
        )
    };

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
