mod app_state;
mod audio_io;
mod ipc;
mod linking;
mod logging;
mod mute_groups;
mod persistence;
mod recording;
mod services;
mod startup;
mod ui_recovery;
mod window_setup;

use tauri::Manager;

fn finalize(app: &tauri::AppHandle) {
    let Some(state) = app.try_state::<app_state::AppState>() else {
        return;
    };
    if state
        .closing
        .swap(true, std::sync::atomic::Ordering::AcqRel)
    {
        return;
    }
    // close takes the input-operation lock, draining any starter that already
    // passed its closing check. Later starters reject closing under that lock.
    if let Err(error) = services::playback::close(state.inner()) {
        tracing::error!(%error, "Failed to save remix on close; live restart profile is preserved");
    }
    if let Err(error) = state.recorder.stop() {
        tracing::error!(%error, "Failed to finalize recording on close");
    }
    if let Err(error) = state.exporter.shutdown() {
        tracing::error!(%error, "Failed to finalize export on close");
    }
    if let Err(error) = services::persistence::save_active_profile(state.inner()) {
        tracing::warn!(%error, "Failed to save active profile on close");
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let ui_recovery = ui_recovery::UiRecovery::default();
    let builder = ui_recovery::configure_builder(tauri::Builder::default(), ui_recovery.clone());

    builder
        .setup(move |app| {
            window_setup::apply_startup_window_size(app.handle());

            let app_state = startup::initialize_runtime(app.handle());

            app.manage(app_state);
            services::persistence::start_autosave(app.handle());
            app.manage(ui_recovery);

            Ok(())
        })
        .plugin(tauri_plugin_opener::init())
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
                finalize(window.app_handle());
            }
        })
        .invoke_handler(tauri::generate_handler![
            ipc::commands::engine::get_engine_state,
            ipc::commands::engine::get_signal_snapshot,
            ipc::commands::engine::set_rta_target,
            ipc::commands::engine::set_meter_view,
            ipc::commands::engine::apply_processing,
            ipc::commands::effects::set_effect_settings,
            ipc::commands::effects::apply_effect_tone,
            ipc::commands::effects::prepare_effect_bus,
            ipc::commands::mixer::set_channel_gain_db,
            ipc::commands::mixer::set_channel_input_gain_db,
            ipc::commands::mixer::set_solo_mode,
            ipc::commands::mixer::set_monitor_gain_db,
            ipc::commands::mixer::set_monitor_mute,
            ipc::commands::mixer::set_channel_solo,
            ipc::commands::mixer::clear_solos,
            ipc::commands::mixer::set_channel_mute,
            ipc::commands::mixer::set_channel_pan,
            ipc::commands::mixer::set_channel_polarity_inverted,
            ipc::commands::mixer::set_master_gain_db,
            ipc::commands::mixer::set_master_mute,
            ipc::commands::mixer::set_master_limiter_threshold_db,
            ipc::commands::mixer::set_bus_gain_db,
            ipc::commands::mixer::set_bus_mute,
            ipc::commands::mixer::set_bus_solo,
            ipc::commands::mixer::set_bus_pan,
            ipc::commands::mixer::set_bus_polarity_inverted,
            ipc::commands::linking::get_linking_snapshot,
            ipc::commands::linking::set_channel_linked,
            ipc::commands::linking::set_bus_linked,
            ipc::commands::mute_groups::get_mute_groups_snapshot,
            ipc::commands::mute_groups::set_mute_group_name,
            ipc::commands::mute_groups::set_mute_group_active,
            ipc::commands::mute_groups::set_mute_group_channel_member,
            ipc::commands::mute_groups::set_mute_group_bus_member,
            ipc::commands::eq::set_channel_eq_band_enabled,
            ipc::commands::eq::set_channel_eq_band_type,
            ipc::commands::eq::set_channel_eq_band_frequency_hz,
            ipc::commands::eq::set_channel_eq_band_gain_db,
            ipc::commands::eq::set_channel_eq_band_q,
            ipc::commands::eq::set_bus_eq_band_enabled,
            ipc::commands::eq::set_bus_eq_band_type,
            ipc::commands::eq::set_bus_eq_band_frequency_hz,
            ipc::commands::eq::set_bus_eq_band_gain_db,
            ipc::commands::eq::set_bus_eq_band_q,
            ipc::commands::dynamics::set_channel_compressor_enabled,
            ipc::commands::dynamics::set_channel_compressor_threshold_db,
            ipc::commands::dynamics::set_channel_compressor_ratio,
            ipc::commands::dynamics::set_channel_compressor_attack_ms,
            ipc::commands::dynamics::set_channel_compressor_release_ms,
            ipc::commands::dynamics::set_channel_compressor_makeup_db,
            ipc::commands::dynamics::set_channel_compressor_detector_mode,
            ipc::commands::dynamics::set_channel_compressor_knee_db,
            ipc::commands::dynamics::set_channel_compressor_sidechain_hpf_hz,
            ipc::commands::dynamics::set_channel_expander_enabled,
            ipc::commands::dynamics::set_channel_expander_threshold_db,
            ipc::commands::dynamics::set_channel_expander_ratio,
            ipc::commands::dynamics::set_channel_expander_attack_ms,
            ipc::commands::dynamics::set_channel_expander_hold_ms,
            ipc::commands::dynamics::set_channel_expander_release_ms,
            ipc::commands::dynamics::set_channel_expander_range_db,
            ipc::commands::dynamics::set_channel_expander_detector_mode,
            ipc::commands::dynamics::set_channel_expander_sidechain_hpf_hz,
            ipc::commands::dynamics::set_bus_compressor_enabled,
            ipc::commands::dynamics::set_bus_compressor_threshold_db,
            ipc::commands::dynamics::set_bus_compressor_ratio,
            ipc::commands::dynamics::set_bus_compressor_attack_ms,
            ipc::commands::dynamics::set_bus_compressor_release_ms,
            ipc::commands::dynamics::set_bus_compressor_makeup_db,
            ipc::commands::dynamics::set_bus_compressor_detector_mode,
            ipc::commands::dynamics::set_bus_compressor_knee_db,
            ipc::commands::dynamics::set_bus_compressor_sidechain_hpf_hz,
            ipc::commands::dynamics::set_bus_expander_enabled,
            ipc::commands::dynamics::set_bus_expander_threshold_db,
            ipc::commands::dynamics::set_bus_expander_ratio,
            ipc::commands::dynamics::set_bus_expander_attack_ms,
            ipc::commands::dynamics::set_bus_expander_hold_ms,
            ipc::commands::dynamics::set_bus_expander_release_ms,
            ipc::commands::dynamics::set_bus_expander_range_db,
            ipc::commands::dynamics::set_bus_expander_detector_mode,
            ipc::commands::dynamics::set_bus_expander_sidechain_hpf_hz,
            ipc::commands::routing::get_routing_snapshot,
            ipc::commands::routing::set_route_to_master,
            ipc::commands::routing::set_channel_source,
            ipc::commands::routing::apply_input_patch,
            ipc::commands::routing::set_channel_name,
            ipc::commands::routing::set_channel_color,
            ipc::commands::routing::set_channel_icon,
            ipc::commands::routing::set_strip_label,
            ipc::commands::routing::set_bus_name,
            ipc::commands::routing::set_bus_color,
            ipc::commands::routing::set_bus_icon,
            ipc::commands::routing::set_bus_type,
            ipc::commands::routing::set_bus_to_master,
            ipc::commands::routing::set_send_enabled,
            ipc::commands::routing::set_send_tap_point,
            ipc::commands::routing::set_send_level,
            ipc::commands::devices::list_input_devices,
            ipc::commands::devices::list_output_devices,
            ipc::commands::devices::get_audio_io_state,
            ipc::commands::devices::set_input_device,
            ipc::commands::devices::clear_input_device,
            ipc::commands::devices::set_output_device,
            ipc::commands::devices::clear_output_device,
            ipc::commands::devices::set_monitor_output_device,
            ipc::commands::devices::clear_monitor_output_device,
            ipc::commands::profiles::list_profiles,
            ipc::commands::profiles::save_profile,
            ipc::commands::profiles::load_profile,
            ipc::commands::profiles::delete_profile,
            ipc::commands::profiles::duplicate_profile,
            ipc::commands::profiles::rename_profile,
            ipc::commands::profiles::import_profile,
            ipc::commands::profiles::export_profile,
            ipc::commands::profiles::open_profile_exports,
            ipc::commands::recording::get_recording_status,
            ipc::commands::recording::start_recording,
            ipc::commands::recording::stop_recording,
            ipc::commands::recording::list_recording_sessions,
            ipc::commands::recording::recover_recording_session,
            ipc::commands::recording::open_recording_session,
            ipc::commands::recording::get_playback_status,
            ipc::commands::recording::open_recording_playback,
            ipc::commands::recording::set_recording_playback,
            ipc::commands::recording::seek_recording_playback,
            ipc::commands::recording::set_playback_program,
            ipc::commands::recording::return_to_live_input,
            ipc::commands::recording::save_recording_mix,
            ipc::commands::recording::get_export_status,
            ipc::commands::recording::export_recording_mix,
            ipc::commands::recording::cancel_recording_export,
            ipc::commands::recording::open_recording_export,
            ipc::commands::system::get_log_dir,
            ui_recovery::get_ui_recovery_diagnostics,
            ui_recovery::report_ui_ready,
            ui_recovery::acknowledge_ui_recovery,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            if matches!(event, tauri::RunEvent::ExitRequested { .. }) {
                finalize(app);
            }
        });
}
