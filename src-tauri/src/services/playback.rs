use super::persistence;
use crate::app_state::AppState;
use crate::audio_io::AudioDeviceStatus;
use crate::recording::{
    playback::{LiveState, PlaybackStatus},
    session,
};
use mxyzptlk_audio_engine::InputSource;
use std::path::Path;

pub fn open(state: &AppState, path: String) -> Result<PlaybackStatus, String> {
    open_with(state, path, |source| {
        state.input_manager.set_playback_source(source)
    })
}

fn open_with(
    state: &AppState,
    path: String,
    install: impl FnOnce(InputSource) -> Result<(), String>,
) -> Result<PlaybackStatus, String> {
    let _input = state
        .input_device_lock
        .lock()
        .map_err(|_| "Input selection unavailable.")?;
    if state.closing.load(std::sync::atomic::Ordering::Acquire) {
        return Err("The application is closing; playback cannot open.".into());
    }
    let record = state.recorder.status()?;
    if record.recording || record.finishing {
        return Err("Stop recording before opening playback.".into());
    }
    let path = Path::new(&path);
    if !path.is_absolute() {
        return Err("Use an absolute recording session path.".into());
    }
    let session = session::load(path)?;
    let mix = session::load_mix(path, &session)?;
    persistence::validate_profile(state, &mix)?;
    if state.playback.active() {
        save_mix_locked(state)?;
    } else {
        persistence::save_active_profile(state)?;
    }
    let live = LiveState {
        device: state
            .audio_io_state
            .lock()
            .map_err(|_| "Audio state unavailable.")?
            .selected_input_device_id
            .clone(),
        mix: persistence::capture_profile(state)?,
    };
    let (source, _) = state.playback.open(path, live)?;
    let result = install(source).and_then(|_| persistence::apply_playback_profile(state, &mix));
    if let Err(error) = result {
        let recovery = restore_live(state);
        return Err(match recovery {
            Ok(()) => error,
            Err(recovery) => format!("{error}; could not fully restore Live input: {recovery}"),
        });
    }
    state.playback.status()
}

pub fn set_playing(state: &AppState, playing: bool) -> Result<PlaybackStatus, String> {
    let _input = state
        .input_device_lock
        .lock()
        .map_err(|_| "Input selection unavailable.")?;
    if playing
        && state
            .audio_io_state
            .lock()
            .map_err(|_| "Audio state unavailable.")?
            .output_status
            != AudioDeviceStatus::Running
    {
        return Err("Select a running Program Output in Setup to clock playback. Playback remains monitor-only until explicitly enabled for program.".into());
    }
    state.playback.set_playing(playing)?;
    state.playback.status()
}

pub fn seek(
    state: &AppState,
    seconds: f64,
    loop_start: Option<f64>,
    loop_end: Option<f64>,
) -> Result<PlaybackStatus, String> {
    seek_with(state, seconds, loop_start, loop_end, |source| {
        state.input_manager.set_playback_source(source)
    })
}

fn seek_with(
    state: &AppState,
    seconds: f64,
    loop_start: Option<f64>,
    loop_end: Option<f64>,
    install: impl FnOnce(InputSource) -> Result<(), String>,
) -> Result<PlaybackStatus, String> {
    let _input = state
        .input_device_lock
        .lock()
        .map_err(|_| "Input selection unavailable.")?;
    let range = match (loop_start, loop_end) {
        (None, None) => None,
        (Some(start), Some(end)) => Some((start, end)),
        _ => return Err("Set both loop boundaries or clear both.".into()),
    };
    let source = state.playback.seek(seconds, range)?;
    if let Err(error) = install(source) {
        let save_error = save_mix_locked(state).err();
        let restore_error = restore_live(state).err();
        let mut error = match restore_error {
            Some(restore) => format!("{error}; could not fully restore Live input: {restore}"),
            None => format!("{error}; Live input was restored."),
        };
        if let Some(save) = save_error {
            error.push_str(&format!(" The remix could not be saved: {save}"));
        }
        return Err(error);
    }
    state.playback.status()
}

pub fn set_program(state: &AppState, enabled: bool) -> Result<PlaybackStatus, String> {
    let _input = state
        .input_device_lock
        .lock()
        .map_err(|_| "Input selection unavailable.")?;
    state.playback.set_program_enabled(enabled)?;
    state.playback.status()
}

pub fn save_mix(state: &AppState) -> Result<(), String> {
    // Capture the session identity and its settings under the same source
    // barrier. Otherwise Return Live/Open can change the mix between them.
    let _input = state
        .input_device_lock
        .lock()
        .map_err(|_| "Input selection unavailable.")?;
    save_mix_locked(state)
}

fn save_mix_locked(state: &AppState) -> Result<(), String> {
    let status = state.playback.status()?;
    let path = status
        .session_path
        .ok_or("Open a recording before saving its mix.")?;
    let mix = persistence::capture_profile(state)?;
    session::save_mix(Path::new(&path), &mix)
}

pub fn return_to_live(state: &AppState) -> Result<PlaybackStatus, String> {
    let _input = state
        .input_device_lock
        .lock()
        .map_err(|_| "Input selection unavailable.")?;
    if state.playback.active() {
        let save_error = save_mix_locked(state).err();
        let restore_error = restore_live(state).err();
        if let Some(error) = restore_error {
            return Err(match save_error {
                Some(save) => format!("{error}; the remix could not be saved either: {save}"),
                None => error,
            });
        }
        if let Some(error) = save_error {
            return Err(format!(
                "Live input was restored, but the remix could not be saved: {error}"
            ));
        }
    }
    state.playback.status()
}

fn restore_live(state: &AppState) -> Result<(), String> {
    let live = state.playback.live_state()?;
    state.playback.set_playing(false)?;
    state.playback.set_program_enabled(false)?;
    persistence::apply_playback_profile(state, &live.mix)?;
    state.playback.close()?;
    // Device selection was never persisted as the playback source. Exact-device
    // recovery still applies if the live interface was unplugged during remixing.
    match live.device {
        Some(device) => state.input_manager.select_device(device),
        None => state.input_manager.clear_device(),
    }
}

pub fn close(state: &AppState) -> Result<(), String> {
    let _input = state
        .input_device_lock
        .lock()
        .map_err(|_| "Input selection unavailable.")?;
    if !state.playback.active() {
        return Ok(());
    }
    let save_error = save_mix_locked(state).err();
    let live = state.playback.live_state()?;
    state.playback.set_playing(false)?;
    state.playback.set_program_enabled(false)?;
    persistence::apply_playback_profile(state, &live.mix)?;
    state.playback.close()?;
    if let Some(error) = save_error {
        return Err(format!(
            "Live restart settings were restored, but the remix could not be saved: {error}"
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::persistence::PersistedState;
    use crate::recording::playback::test_support::{configuration, TestSession};
    use std::fs;
    use std::sync::{mpsc, Arc};
    use std::thread;
    use std::time::Duration;

    fn state(recording: &TestSession) -> AppState {
        let state = AppState::new(
            configuration(),
            recording.root.join("state.json"),
            PersistedState::default(),
        );
        state
            .engine
            .parameters
            .channel(0)
            .unwrap()
            .set_gain_linear(0.25);
        state
    }

    fn gain(state: &AppState) -> f32 {
        state.engine.parameters.channel(0).unwrap().gain_linear()
    }

    #[test]
    fn closing_rejects_new_recording_and_playback_before_touching_files_or_devices() {
        let recording = TestSession::new(&[100]);
        let state = state(&recording);
        state
            .closing
            .store(true, std::sync::atomic::Ordering::Release);
        assert!(open_with(&state, recording.path(), |_| panic!(
            "must not install playback"
        ))
        .unwrap_err()
        .contains("application is closing"));
        assert!(
            crate::services::recording::start_recording(&state, "Service".into(), None)
                .unwrap_err()
                .contains("application is closing")
        );
        assert!(!state.playback.active());
        assert!(!state.recorder.status().unwrap().recording);
        assert!(!state.persistence_path.exists());
    }

    #[test]
    fn returning_live_restores_the_original_mix_even_when_remix_save_fails() {
        let recording = TestSession::new(&[100]);
        let state = state(&recording);
        open(&state, recording.path()).unwrap();
        assert!((gain(&state) - 0.5).abs() < 0.000_1);
        state
            .engine
            .parameters
            .channel(0)
            .unwrap()
            .set_gain_linear(0.75);
        fs::create_dir(recording.root.join("remix.json")).unwrap();
        let error = return_to_live(&state).unwrap_err();
        assert!(error.contains("Live input was restored"));
        assert!(!state.playback.active());
        assert!((gain(&state) - 0.25).abs() < 0.000_1);
        assert_eq!(
            state.audio_io_state.lock().unwrap().input_status,
            AudioDeviceStatus::Stopped
        );
        assert!(recording.root.join(session::track_name(0, 0)).is_file());
    }

    #[test]
    fn closing_restores_restart_settings_after_a_save_failure() {
        let recording = TestSession::new(&[100]);
        let state = state(&recording);
        open(&state, recording.path()).unwrap();
        fs::create_dir(recording.root.join("remix.json")).unwrap();
        assert!(close(&state)
            .unwrap_err()
            .contains("Live restart settings were restored"));
        assert!(!state.playback.active());
        assert!((gain(&state) - 0.25).abs() < 0.000_1);
        persistence::save_active_profile(&state).unwrap();
        let saved = crate::persistence::load_or_default(&state.persistence_path);
        let gain_db = saved.last_session.unwrap().engine.channels[0].gain_db;
        assert!((10.0_f32.powf(gain_db / 20.0) - 0.25).abs() < 0.000_1);
    }

    #[test]
    fn failed_open_source_installation_returns_to_the_original_live_state() {
        let first = TestSession::new(&[100]);
        let second = TestSession::new(&[100]);
        let state = state(&first);
        open(&state, first.path()).unwrap();
        state
            .engine
            .parameters
            .channel(0)
            .unwrap()
            .set_gain_linear(0.75);
        let error = open_with(&state, second.path(), |_| {
            Err("Test source unavailable".into())
        })
        .unwrap_err();
        assert!(error.contains("Test source unavailable"));
        assert!(!state.playback.active());
        assert!((gain(&state) - 0.25).abs() < 0.000_1);
        let saved = session::load_mix(&first.root, &session::load(&first.root).unwrap()).unwrap();
        assert!((10.0_f32.powf(saved.engine.channels[0].gain_db / 20.0) - 0.75).abs() < 0.000_1);
        assert!(!second.root.join("remix.json").exists());
    }

    #[test]
    fn failed_seek_installation_saves_the_remix_and_returns_live() {
        let recording = TestSession::new(&[800]);
        let state = state(&recording);
        open(&state, recording.path()).unwrap();
        state
            .engine
            .parameters
            .channel(0)
            .unwrap()
            .set_gain_linear(0.75);
        let error = seek_with(&state, 0.05, None, None, |_| {
            Err("Test source unavailable".into())
        })
        .unwrap_err();
        assert!(error.contains("Live input was restored"));
        assert!(!state.playback.active());
        assert!((gain(&state) - 0.25).abs() < 0.000_1);
        let saved =
            session::load_mix(&recording.root, &session::load(&recording.root).unwrap()).unwrap();
        assert!((10.0_f32.powf(saved.engine.channels[0].gain_db / 20.0) - 0.75).abs() < 0.000_1);
    }

    #[test]
    fn save_mix_waits_for_source_changes_and_never_saves_a_live_mix_as_a_remix() {
        let recording = TestSession::new(&[100]);
        let state = Arc::new(state(&recording));
        open(&state, recording.path()).unwrap();
        let input_guard = state.input_device_lock.lock().unwrap();
        let (started, ready) = mpsc::channel();
        let (finished, result) = mpsc::channel();
        let worker_state = state.clone();
        let worker = thread::spawn(move || {
            started.send(()).unwrap();
            finished.send(save_mix(&worker_state)).unwrap();
        });
        ready.recv().unwrap();
        assert!(result.recv_timeout(Duration::from_millis(30)).is_err());
        // Complete the source transition while holding the same barrier used
        // by Return Live, then allow the pending Save command to inspect it.
        let live = state.playback.live_state().unwrap();
        persistence::apply_playback_profile(&state, &live.mix).unwrap();
        state.playback.close().unwrap();
        drop(input_guard);
        assert!(result
            .recv_timeout(Duration::from_secs(2))
            .unwrap()
            .is_err());
        worker.join().unwrap();
        assert!(!recording.root.join("remix.json").exists());
    }
}
