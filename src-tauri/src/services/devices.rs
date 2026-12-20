use tracing::warn;

use crate::app_state::AppState;
use crate::audio_io::input::{self, InputDeviceInfo};
use crate::audio_io::output::{self, OutputDeviceInfo};
use crate::audio_io::AudioIoState;
use crate::services::persistence;

pub fn list_input_devices() -> Result<Vec<InputDeviceInfo>, String> {
    input::list_input_devices()
}

pub fn list_output_devices() -> Result<Vec<OutputDeviceInfo>, String> {
    output::list_output_devices()
}

pub fn get_audio_io_state(state: &AppState) -> Result<AudioIoState, String> {
    let (input_dropped_frames, input_partial_samples, input_stream_errors) =
        state.input_diagnostics.counters();
    let buffered_frames = state.monitor_bridge.buffered_frames();
    let (dropped_frames, underflow_frames) = state.monitor_bridge.diagnostics();
    let mut audio_state = state
        .audio_io_state
        .lock()
        .map_err(|_| "audio I/O state lock poisoned".to_string())?;
    audio_state.input_dropped_frames = input_dropped_frames;
    audio_state.input_partial_samples = input_partial_samples;
    audio_state.input_stream_errors = input_stream_errors;
    audio_state.monitor_buffered_frames = buffered_frames;
    audio_state.monitor_dropped_frames = dropped_frames;
    audio_state.monitor_underflow_frames = underflow_frames;
    Ok(audio_state.clone())
}

pub fn set_input_device(state: &AppState, device_id: String) -> Result<(), String> {
    let _input_device_guard = state
        .input_device_lock
        .lock()
        .map_err(|_| "input device selection lock poisoned".to_string())?;
    if state.playback.active() {
        return Err("Return to Live input before changing the input device.".into());
    }
    if state.recorder.buffer.active() {
        return Err("Stop recording before changing the input device.".into());
    }
    if let Err(error) = persistence::save_active_profile(state) {
        warn!(%error, "failed to save active profile before device switch");
    }

    // The target profile must be fully applied before the manager can admit
    // frames from the new device or from a later automatic recovery.
    persistence::restore_profile_for_device(state, &device_id)?;

    let start_result = state.input_manager.select_device(device_id.clone());

    let persistence_result = persistence::set_selected_input_device(state, Some(device_id));
    combine_selection_results(start_result, persistence_result, "input")
}

pub fn clear_input_device(state: &AppState) -> Result<(), String> {
    let _input_device_guard = state
        .input_device_lock
        .lock()
        .map_err(|_| "input device selection lock poisoned".to_string())?;
    if state.playback.active() {
        return Err("Return to Live input before clearing the input device.".into());
    }
    if state.recorder.buffer.active() {
        return Err("Stop recording before clearing the input device.".into());
    }
    if let Err(error) = persistence::save_active_profile(state) {
        warn!(%error, "failed to save active profile before clearing device");
    }

    state.input_manager.clear_device()?;

    persistence::set_selected_input_device(state, None)?;

    Ok(())
}

fn combine_selection_results(
    start_result: Result<(), String>,
    persistence_result: Result<(), String>,
    label: &str,
) -> Result<(), String> {
    match (start_result, persistence_result) {
        (Ok(()), Ok(())) => Ok(()),
        (Err(start_error), Ok(())) => Err(start_error),
        (Ok(()), Err(persistence_error)) => Err(persistence_error),
        (Err(start_error), Err(persistence_error)) => Err(format!(
            "{start_error}; also failed to persist {label} selection: {persistence_error}"
        )),
    }
}

pub fn set_output_device(state: &AppState, device_id: String) -> Result<(), String> {
    let _output_device_guard = state
        .output_device_lock
        .lock()
        .map_err(|_| "output device selection lock poisoned".to_string())?;
    let monitor_device_id = state
        .audio_io_state
        .lock()
        .map_err(|_| "audio I/O state lock poisoned".to_string())?
        .selected_monitor_device_id
        .clone();
    if monitor_device_id.as_deref() == Some(device_id.as_str()) {
        return Err("program and monitor outputs must use different devices".to_string());
    }

    let start_result = state.output_manager.select_device(device_id.clone());
    let persistence_result = persistence::set_selected_output_device(state, Some(device_id));

    match (start_result, persistence_result) {
        (Ok(()), Ok(())) => Ok(()),
        (Err(start_error), Ok(())) => Err(start_error),
        (Ok(()), Err(persistence_error)) => Err(persistence_error),
        (Err(start_error), Err(persistence_error)) => Err(format!(
            "{start_error}; also failed to persist output selection: {persistence_error}"
        )),
    }
}

pub fn clear_output_device(state: &AppState) -> Result<(), String> {
    let _output_device_guard = state
        .output_device_lock
        .lock()
        .map_err(|_| "output device selection lock poisoned".to_string())?;
    state.output_manager.clear_device()?;
    persistence::set_selected_output_device(state, None)
}

pub fn set_monitor_output_device(state: &AppState, device_id: String) -> Result<(), String> {
    let _output_device_guard = state
        .output_device_lock
        .lock()
        .map_err(|_| "output device selection lock poisoned".to_string())?;
    let program_device_id = state
        .audio_io_state
        .lock()
        .map_err(|_| "audio I/O state lock poisoned".to_string())?
        .selected_output_device_id
        .clone();
    if program_device_id.as_deref() == Some(device_id.as_str()) {
        return Err("program and monitor outputs must use different devices".to_string());
    }

    let start_result = state
        .monitor_output_manager
        .select_device(device_id.clone());
    let persistence_result = persistence::set_selected_monitor_device(state, Some(device_id));

    match (start_result, persistence_result) {
        (Ok(()), Ok(())) => Ok(()),
        (Err(start_error), Ok(())) => Err(start_error),
        (Ok(()), Err(persistence_error)) => Err(persistence_error),
        (Err(start_error), Err(persistence_error)) => Err(format!(
            "{start_error}; also failed to persist monitor selection: {persistence_error}"
        )),
    }
}

pub fn clear_monitor_output_device(state: &AppState) -> Result<(), String> {
    let _output_device_guard = state
        .output_device_lock
        .lock()
        .map_err(|_| "output device selection lock poisoned".to_string())?;
    state.monitor_output_manager.clear_device()?;
    persistence::set_selected_monitor_device(state, None)
}
