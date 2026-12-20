use super::*;
use crate::persistence::PersistedState;
use std::fs;

// Stop at the boundary before device selection. All files live under an
// isolated temporary directory, and the manager threads remain idle.
struct Fixture(PathBuf);

impl Fixture {
    fn new(case: &str) -> Self {
        let dir =
            std::env::temp_dir().join(format!("mxyzptlk-startup-{case}-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        Self(dir)
    }

    fn path(&self) -> PathBuf {
        self.0.join("state-v1.json")
    }

    fn prepare(&self) -> AppState {
        prepare_runtime(self.path(), false)
    }

    fn armed(&self) -> PersistedState {
        let mut mix = services::persistence::capture_profile(&self.prepare()).unwrap();
        mix.updated_at_epoch_ms = 1;
        mix.engine.channels[0].gain_db = -13.5;
        mix.engine.monitor_muted = true;
        PersistedState {
            selected_input_device_id: Some("coreaudio:card".into()),
            selected_output_device_id: Some("coreaudio:program".into()),
            selected_monitor_device_id: Some("coreaudio:phones".into()),
            last_session: Some(mix),
            ..Default::default()
        }
    }

    fn disk(&self) -> PersistedState {
        serde_json::from_slice(&fs::read(self.path()).unwrap()).unwrap()
    }

    fn preserved_original(&self, bytes: &[u8]) {
        assert!(fs::read_dir(&self.0).unwrap().flatten().any(|entry| {
            entry
                .file_name()
                .to_string_lossy()
                .starts_with("state-v1.json.corrupt-")
                && fs::read(entry.path()).unwrap() == bytes
        }));
    }
}

impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn assert_disarmed(state: &PersistedState) {
    assert!(state.selected_input_device_id.is_none());
    assert!(state.selected_output_device_id.is_none());
    assert!(state.selected_monitor_device_id.is_none());
}

fn assert_mix_restored(state: &AppState) {
    let mix = services::persistence::capture_profile(state).unwrap();
    assert!((mix.engine.channels[0].gain_db + 13.5).abs() < 0.001);
    assert!(mix.engine.monitor_muted);
    assert!(!mix.engine.master_muted);
}

fn warning(state: &AppState) -> Option<String> {
    services::devices::get_audio_io_state(state)
        .unwrap()
        .startup_warning
}

#[test]
fn only_a_valid_primary_may_restore_saved_devices_regardless_of_timestamp() {
    let dir = Fixture::new("valid");
    let fresh = dir.prepare();
    assert_disarmed(&fresh.persisted_state.lock().unwrap());
    assert!(warning(&fresh).is_none());
    assert!(!dir.path().exists());

    let saved = dir.armed();
    persistence::save(&dir.path(), &saved).unwrap();
    let live = dir.prepare();
    assert_mix_restored(&live);
    assert!(warning(&live).is_none());
    let devices = live.persisted_state.lock().unwrap();
    assert_eq!(
        devices.selected_input_device_id,
        saved.selected_input_device_id
    );
    assert_eq!(
        devices.selected_output_device_id,
        saved.selected_output_device_id
    );
    assert_eq!(
        devices.selected_monitor_device_id,
        saved.selected_monitor_device_id
    );
    let local = prepare_runtime(dir.path(), true);
    assert_disarmed(&local.persisted_state.lock().unwrap());
    assert!(warning(&local).unwrap().contains("folder"));
    assert_mix_restored(&local);
}

#[test]
fn missing_or_unreadable_primary_never_autoarms_an_older_backup() {
    for missing in [true, false] {
        let dir = Fixture::new(if missing { "missing" } else { "invalid" });
        let saved = dir.armed();
        persistence::save(&dir.path(), &saved).unwrap();
        persistence::save(&dir.path(), &saved).unwrap();
        if missing {
            fs::remove_file(dir.path()).unwrap();
        } else {
            fs::write(dir.path(), b"{ unfinished").unwrap();
        }
        let recovered = dir.prepare();
        assert_mix_restored(&recovered);
        assert_disarmed(&recovered.persisted_state.lock().unwrap());
        assert!(warning(&recovered).unwrap().contains("Backup"));
        assert_disarmed(&dir.disk());
        assert_disarmed(&dir.prepare().persisted_state.lock().unwrap());
        if !missing {
            dir.preserved_original(b"{ unfinished");
        }
    }
}

#[test]
fn rejected_mix_keeps_current_profile_library_and_previous_valid_mix() {
    let dir = Fixture::new("rejected");
    let mut saved = dir.armed();
    persistence::save(&dir.path(), &saved).unwrap();
    let valid = fs::read(dir.path()).unwrap();
    saved
        .named_profiles
        .insert("Sunday".into(), saved.last_session.clone().unwrap());
    saved.last_session.as_mut().unwrap().engine.master_gain_db = 80.0;
    persistence::save(&dir.path(), &saved).unwrap();
    let original = fs::read(dir.path()).unwrap();
    let recovered = dir.prepare();
    assert!(warning(&recovered).unwrap().contains("Backup"));
    assert_mix_restored(&recovered);
    assert_disarmed(&recovered.persisted_state.lock().unwrap());
    let recovered_file = dir.disk();
    assert_disarmed(&recovered_file);
    assert!(recovered_file.named_profiles.contains_key("Sunday"));
    dir.preserved_original(&original);
    assert_eq!(fs::read(dir.0.join("state-v1.json.bak")).unwrap(), valid);
}

#[test]
fn missing_or_invalid_session_without_backup_stays_muted_across_restarts() {
    for missing in [true, false] {
        let dir = Fixture::new(if missing { "empty" } else { "unsafe" });
        let mut saved = dir.armed();
        if missing {
            saved.last_session = None;
        } else {
            saved.last_session.as_mut().unwrap().engine.channels.pop();
        }
        persistence::save(&dir.path(), &saved).unwrap();
        let original = fs::read(dir.path()).unwrap();
        let recovered = dir.prepare();
        assert!(warning(&recovered).unwrap().contains("muted"));
        assert_disarmed(&dir.disk());
        dir.preserved_original(&original);
        for state in [recovered, dir.prepare()] {
            assert_disarmed(&state.persisted_state.lock().unwrap());
            assert!(state.engine.parameters.master().muted());
            assert!(state.engine.parameters.monitor().muted());
        }
    }
}
