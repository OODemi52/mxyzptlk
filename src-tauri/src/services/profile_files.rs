use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use mxyzptlk_audio_engine::ChannelSource;
use serde::{Deserialize, Serialize};

use crate::app_state::AppState;
use crate::mute_groups::MUTE_GROUP_COUNT;
use crate::persistence::{self, MixProfile};

use super::persistence::{update_persisted_state, validate_profile, validate_profile_name};

const VERSION: u32 = 1;
const MAX_BYTES: usize = 2 * 1024 * 1024;
static EXPORT_NONCE: AtomicU64 = AtomicU64::new(0);

#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct ProfileFile {
    version: u32,
    name: String,
    mix: MixProfile,
}

pub fn import_profile(
    state: &AppState,
    document: &str,
    name: Option<String>,
) -> Result<String, String> {
    if document.len() > MAX_BYTES {
        return Err("Profile files must be 2 MiB or smaller.".into());
    }
    let file: ProfileFile =
        serde_json::from_str(document).map_err(|error| format!("Invalid profile JSON: {error}"))?;
    if file.version != VERSION {
        return Err(format!("Unsupported profile version: {}.", file.version));
    }
    let name = validate_profile_name(name.unwrap_or(file.name))?;
    let mut mix = file.mix;
    validate_mix(state, &mix)?;
    mix.clear_solos();
    mix.updated_at_epoch_ms = persistence::now_epoch_ms();

    // Collision check and disk commit share the same lock. Import deliberately
    // never calls recall, touches live controls, or replaces last_session.
    update_persisted_state(state, |persisted| {
        if persisted.named_profiles.contains_key(&name) {
            return Err(format!(
                "A profile named \"{name}\" already exists. Choose a different name."
            ));
        }
        persisted.named_profiles.insert(name.clone(), mix);
        Ok(name)
    })
}

pub fn export_profile(
    state: &AppState,
    app_data: &Path,
    name: String,
    expected: Option<u64>,
) -> Result<PathBuf, String> {
    let name = validate_profile_name(name)?;
    let mut mix = super::persistence::saved_profile(state, name.clone(), expected)?;
    validate_mix(state, &mix)?;
    mix.clear_solos();
    let bytes = serde_json::to_vec_pretty(&ProfileFile {
        version: VERSION,
        name,
        mix,
    })
    .map_err(|error| error.to_string())?;
    if bytes.len() > MAX_BYTES {
        return Err("This profile exceeds the 2 MiB export limit.".into());
    }

    let folder = exports_folder(app_data)?;
    // Names stay inside the document, never in paths. create_new is the final
    // authority even if two app instances export in the same millisecond.
    for _ in 0..100 {
        let nonce = EXPORT_NONCE.fetch_add(1, Ordering::Relaxed);
        let path = folder.join(format!(
            "profile-{}-{}-{nonce}.json",
            persistence::now_epoch_ms(),
            std::process::id()
        ));
        match persistence::write_new_file(&path, &bytes) {
            Ok(()) => return Ok(path),
            Err(error) if error.kind() == ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!("Could not export profile: {error}")),
        }
    }
    Err("Could not create a unique profile export file. Try again.".into())
}

/// Only the backend supplies app_data; IPC never accepts an arbitrary path for
/// this folder or the opener. Refuse a substituted symlink out of the app area.
pub fn exports_folder(app_data: &Path) -> Result<PathBuf, String> {
    if !app_data.is_absolute() {
        return Err("Application data folder must be an absolute path.".into());
    }
    fs::create_dir_all(app_data).map_err(|error| error.to_string())?;
    let app_data = app_data.canonicalize().map_err(|error| error.to_string())?;
    let folder = app_data.join("profile-exports");
    fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
    if fs::symlink_metadata(&folder)
        .map_err(|error| error.to_string())?
        .file_type()
        .is_symlink()
    {
        return Err("The profile exports folder cannot be a symbolic link.".into());
    }
    let folder = folder.canonicalize().map_err(|error| error.to_string())?;
    if folder.parent() != Some(app_data.as_path()) {
        return Err("The profile exports folder must remain inside application data.".into());
    }
    Ok(folder)
}

fn validate_mix(state: &AppState, mix: &MixProfile) -> Result<(), String> {
    validate_profile(state, mix)?;
    let configuration = state.engine.configuration;
    let channels = configuration.channel_count;
    let buses = configuration.bus_count;
    if mix.engine.configuration.channel_count != channels
        || mix.engine.configuration.bus_count != buses
        || mix.engine.configuration.sample_rate == 0
        || mix.engine.configuration.block_size == 0
        || mix.routing.buses.len() != buses
        || mix.routing.channel_routes.len() != channels
        || (!mix.routing.channel_sources.is_empty()
            && mix.routing.channel_sources.len() != channels)
    {
        return Err("Profile routing or engine layout does not match this mixer.".into());
    }
    // Older saved mixes can omit the optional source/link/group fields. Their
    // defined defaults remain portable; partially sized layouts are rejected.
    for source in &mix.routing.channel_sources {
        if matches!(source, ChannelSource::InputChannel { channel_index } if *channel_index >= channels)
        {
            return Err("Profile contains an out-of-range input channel.".into());
        }
    }
    for (index, bus) in mix.routing.buses.iter().enumerate() {
        if bus.id.0 != index {
            return Err("Profile contains an invalid bus definition.".into());
        }
    }
    for route in &mix.routing.channel_routes {
        if route.sends.len() != buses {
            return Err("Profile has an incompatible send layout.".into());
        }
        for (index, send) in route.sends.iter().enumerate() {
            if send.bus.0 != index || send.level > mix.routing.buses[index].max_send_gain {
                return Err("Profile contains an invalid send destination or level.".into());
            }
        }
    }
    validate_links(&mix.linking.channels, channels)?;
    validate_links(&mix.linking.buses, buses)?;
    if !mix.mute_groups.groups.is_empty() && mix.mute_groups.groups.len() != MUTE_GROUP_COUNT {
        return Err("Profile has an incompatible mute-group layout.".into());
    }
    for group in &mix.mute_groups.groups {
        if group.channels.len() != channels || group.buses.len() != buses {
            return Err("Profile has incompatible mute-group membership.".into());
        }
    }
    Ok(())
}

fn validate_links(flags: &[bool], count: usize) -> Result<(), String> {
    if flags.is_empty() {
        return Ok(());
    }
    if flags.len() != count
        || flags.chunks(2).any(|pair| match pair {
            [first, second] => first != second,
            [last] => *last,
            _ => false,
        })
    {
        return Err("Profile has incompatible adjacent channel/bus links.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::persistence::PersistedState;
    use crate::services::persistence::{capture_profile, load_named_profile, save_named_profile};
    use mxyzptlk_audio_engine::{BusId, EngineConfiguration, EngineStateSnapshot};

    struct TestDirectory(PathBuf);

    impl TestDirectory {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!(
                "mxyzptlk-profile-files-{}-{}-{}",
                std::process::id(),
                persistence::now_epoch_ms(),
                EXPORT_NONCE.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir(&path).expect("create unique test directory");
            Self(path)
        }

        fn state(&self) -> AppState {
            AppState::new(
                EngineConfiguration {
                    sample_rate: 48_000,
                    block_size: 64,
                    channel_count: 2,
                    bus_count: 2,
                },
                self.0.join("state.json"),
                PersistedState::default(),
            )
        }
    }

    impl Drop for TestDirectory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn document(state: &AppState, name: &str) -> String {
        serde_json::to_string(&ProfileFile {
            version: VERSION,
            name: name.into(),
            mix: capture_profile(state).expect("capture test mix"),
        })
        .unwrap()
    }

    fn live_state(state: &AppState) -> serde_json::Value {
        let mut mix = capture_profile(state).unwrap();
        mix.engine =
            EngineStateSnapshot::from_params(state.engine.configuration, &state.engine.parameters);
        mix.updated_at_epoch_ms = 0;
        serde_json::to_value(mix).unwrap()
    }

    #[test]
    fn importing_only_adds_a_named_profile_without_recalling_or_selecting_devices() {
        let directory = TestDirectory::new();
        let state = directory.state();
        let mut file: ProfileFile = serde_json::from_str(&document(&state, "Sunday")).unwrap();
        file.mix.engine.channels[0].gain_db = -12.0;
        file.mix.engine.channels[0].solo = true;
        file.mix.engine.buses[0].solo = true;
        file.mix.routing.channel_routes[0].name = "Lead vocal".into();
        state
            .engine
            .parameters
            .channel(0)
            .unwrap()
            .set_gain_linear(0.5);
        state.engine.parameters.channel(0).unwrap().set_solo(true);
        let before = live_state(&state);
        let original_mix = capture_profile(&state).unwrap();
        {
            let mut persisted = state.persisted_state.lock().unwrap();
            persisted.last_session = Some(original_mix);
            persisted.selected_input_device_id = Some("live X32".into());
            persisted.selected_output_device_id = Some("live HDMI".into());
            persisted.selected_monitor_device_id = Some("headphones".into());
        }
        let prior = state.persisted_state.lock().unwrap().clone();
        let imported =
            import_profile(&state, &serde_json::to_string(&file).unwrap(), None).unwrap();
        assert_eq!(imported, "Sunday");
        assert_eq!(live_state(&state), before);
        let after = state.persisted_state.lock().unwrap();
        assert_eq!(
            serde_json::to_value(&after.last_session).unwrap(),
            serde_json::to_value(&prior.last_session).unwrap()
        );
        assert_eq!(
            after.selected_input_device_id,
            prior.selected_input_device_id
        );
        assert_eq!(
            after.selected_output_device_id,
            prior.selected_output_device_id
        );
        assert_eq!(
            after.selected_monitor_device_id,
            prior.selected_monitor_device_id
        );
        let saved = &after.named_profiles["Sunday"];
        assert_eq!(saved.engine.channels[0].gain_db, -12.0);
        assert_eq!(saved.routing.channel_routes[0].name, "Lead vocal");
        assert!(!saved.engine.channels[0].solo);
        assert!(!saved.engine.buses[0].solo);
        assert!(persistence::load_or_default(&state.persistence_path)
            .named_profiles
            .contains_key("Sunday"));
    }

    #[test]
    fn rejects_bad_json_versions_sizes_and_names_before_writing() {
        let directory = TestDirectory::new();
        let state = directory.state();
        let valid = document(&state, "Sunday");
        let mut future: serde_json::Value = serde_json::from_str(&valid).unwrap();
        future["version"] = serde_json::json!(2);
        assert!(import_profile(&state, "not JSON", None)
            .unwrap_err()
            .contains("Invalid profile JSON"));
        assert!(import_profile(&state, &future.to_string(), None)
            .unwrap_err()
            .contains("Unsupported profile version"));
        assert!(import_profile(&state, &" ".repeat(MAX_BYTES + 1), None)
            .unwrap_err()
            .contains("2 MiB"));
        for name in [" ".to_string(), "x".repeat(65), "bad\nname".to_string()] {
            assert!(import_profile(&state, &valid, Some(name)).is_err());
        }
        assert!(!state.persistence_path.exists());
        assert!(state
            .persisted_state
            .lock()
            .unwrap()
            .named_profiles
            .is_empty());
    }

    #[test]
    fn accepts_the_exact_size_limit_and_trims_an_override_name() {
        let directory = TestDirectory::new();
        let state = directory.state();
        let mut valid = document(&state, "Sunday");
        valid.push_str(&" ".repeat(MAX_BYTES - valid.len()));
        assert_eq!(valid.len(), MAX_BYTES);
        assert_eq!(
            import_profile(&state, &valid, Some("  Rehearsal  ".into())).unwrap(),
            "Rehearsal"
        );
    }

    #[test]
    fn incompatible_mix_sections_are_rejected_before_any_disk_change() {
        let directory = TestDirectory::new();
        let state = directory.state();
        let original = document(&state, "Sunday");
        for invalid in 0..15 {
            let mut file: ProfileFile = serde_json::from_str(&original).unwrap();
            match invalid {
                0 => {
                    file.mix.engine.channels.pop();
                }
                1 => {
                    file.mix.engine.channels[0].eq_bands.pop();
                }
                2 => file.mix.engine.channels[0].gain_db = f32::MAX,
                3 => file.mix.engine.configuration.channel_count += 1,
                4 => {
                    file.mix.routing.buses.pop();
                }
                5 => file.mix.routing.buses[0].id = BusId(99),
                6 => {
                    file.mix.routing.channel_routes[0].sends.pop();
                }
                7 => file.mix.routing.channel_routes[0].sends[0].bus = BusId(99),
                8 => {
                    file.mix.routing.channel_sources[0] =
                        ChannelSource::InputChannel { channel_index: 99 }
                }
                9 => file.mix.linking.channels[0] = true,
                10 => {
                    file.mix.mute_groups.groups[0].channels.pop();
                }
                11 => file.mix.engine.delay.feedback = 1.0,
                12 => file.mix.engine.chorus.depth_ms = 12.0,
                13 => {
                    file.mix.engine.delay.enabled = true;
                    file.mix.engine.delay.bus_index = 99;
                }
                _ => {
                    file.mix.engine.reverb.enabled = true;
                    file.mix.engine.reverb.bus_index = 99;
                }
            }
            assert!(
                import_profile(&state, &serde_json::to_string(&file).unwrap(), None).is_err(),
                "accepted invalid case {invalid}"
            );
            assert!(!state.persistence_path.exists());
        }
    }

    #[test]
    fn older_profiles_default_to_bypassed_delay_and_chorus() {
        let directory = TestDirectory::new();
        let state = directory.state();
        let mut file: serde_json::Value =
            serde_json::from_str(&document(&state, "Legacy")).unwrap();
        let snapshot = file["mix"]["engine"].as_object_mut().unwrap();
        snapshot.remove("delay");
        snapshot.remove("chorus");
        let restored: ProfileFile = serde_json::from_value(file).unwrap();
        assert!(!restored.mix.engine.delay.enabled);
        assert!(!restored.mix.engine.chorus.enabled);
    }

    #[test]
    fn rejects_finite_excessive_gain_and_silently_clamped_processing() {
        let directory = TestDirectory::new();
        let state = directory.state();
        let before = live_state(&state);
        let original = document(&state, "Untrusted");
        for invalid in 0..15 {
            let mut file: ProfileFile = serde_json::from_str(&original).unwrap();
            let mix = &mut file.mix;
            match invalid {
                0 => mix.engine.channels[0].gain_db = 60.0,
                1 => mix.engine.channels[0].input_gain_db = 61.0,
                2 => mix.engine.buses[1].gain_db = 13.0,
                3 => mix.engine.master_gain_db = 60.0,
                4 => mix.engine.monitor_gain_db = 13.0,
                5 => mix.engine.master_limiter_threshold_db = 4.0,
                6 => mix.engine.channels[1].compressor_makeup_db = 60.0,
                7 => mix.engine.channels[0].expander_ratio = 0.0,
                8 => mix.engine.buses[0].eq_bands[1].gain_db = 60.0,
                9 => mix.engine.buses[0].pan = -3.0,
                10 => mix.engine.reverb.return_gain_db = 60.0,
                11 => mix.engine.reverb.decay_seconds = -1.0,
                12 => mix.routing.buses[0].max_send_gain = 1_000.0,
                13 => {
                    mix.routing.buses[1].max_send_gain = 1_000.0;
                    mix.routing.channel_routes[0].sends[1].level = 1_000.0;
                }
                _ => mix.routing.channel_routes[0].sends[1].level = -1.0,
            }
            assert!(
                import_profile(&state, &serde_json::to_string(&file).unwrap(), None).is_err(),
                "accepted out-of-range case {invalid}"
            );
            assert!(!state.persistence_path.exists());
            assert!(state
                .persisted_state
                .lock()
                .unwrap()
                .named_profiles
                .is_empty());
            assert_eq!(before, live_state(&state));
        }
    }

    #[test]
    fn v010_trim_fader_and_silence_endpoints_survive_transfer_and_recall() {
        let directory = TestDirectory::new();
        let state = directory.state();
        let mut file: ProfileFile = serde_json::from_str(&document(&state, "Legacy")).unwrap();
        let mix = &mut file.mix;
        mix.engine.channels[0].input_gain_db = 60.0;
        mix.engine.channels[0].gain_db = 12.0;
        mix.engine.channels[1].gain_db = -100.0;
        mix.engine.buses[0].gain_db = 12.0;
        mix.engine.master_gain_db = 12.0;
        mix.engine.master_limiter_threshold_db = 0.0;
        mix.engine.monitor_gain_db = 12.0;
        mix.engine.reverb.return_gain_db = 6.0;
        mix.routing.channel_routes[0].sends[0].level = 1.0;
        let mut legacy = serde_json::to_value(file).unwrap();
        legacy["mix"]["routing"]
            .as_object_mut()
            .unwrap()
            .remove("strip_labels");
        import_profile(&state, &legacy.to_string(), None).unwrap();
        load_named_profile(&state, "Legacy".into(), None).unwrap();
        let recalled = capture_profile(&state).unwrap();
        assert!((recalled.engine.channels[0].input_gain_db - 60.0).abs() < 0.0001);
        assert!((recalled.engine.channels[1].gain_db + 100.0).abs() < 0.0001);
        validate_mix(&state, &recalled).unwrap();
        let path = export_profile(&state, &directory.0, "Legacy".into(), None).unwrap();
        import_profile(
            &state,
            &fs::read_to_string(path).unwrap(),
            Some("Copy".into()),
        )
        .unwrap();
    }

    #[test]
    fn legacy_optional_metadata_can_round_trip_without_hardware_rate_matching() {
        let directory = TestDirectory::new();
        let state = directory.state();
        let mut file: ProfileFile = serde_json::from_str(&document(&state, "Legacy")).unwrap();
        file.mix.linking.channels.clear();
        file.mix.linking.buses.clear();
        file.mix.mute_groups.groups.clear();
        file.mix.routing.channel_sources.clear();
        file.mix.engine.configuration.sample_rate = 44_100;
        file.mix.engine.configuration.block_size = 512;
        import_profile(&state, &serde_json::to_string(&file).unwrap(), None).unwrap();
        let path = export_profile(&state, &directory.0, "Legacy".into(), None).unwrap();
        import_profile(
            &state,
            &fs::read_to_string(path).unwrap(),
            Some("Copy".into()),
        )
        .unwrap();
        assert_eq!(state.engine.configuration.sample_rate, 48_000);
    }

    #[test]
    fn duplicate_import_never_overwrites_and_can_be_renamed() {
        let directory = TestDirectory::new();
        let state = directory.state();
        let valid = document(&state, "Sunday");
        import_profile(&state, &valid, None).unwrap();
        let before = fs::read(&state.persistence_path).unwrap();
        assert_eq!(
            import_profile(&state, &valid, None).unwrap_err(),
            "A profile named \"Sunday\" already exists. Choose a different name."
        );
        assert_eq!(fs::read(&state.persistence_path).unwrap(), before);
        assert_eq!(
            import_profile(&state, &valid, Some("Sunday copy".into())).unwrap(),
            "Sunday copy"
        );
    }

    #[test]
    fn concurrent_imports_with_the_same_name_have_only_one_winner() {
        let directory = TestDirectory::new();
        let state = directory.state();
        let valid = document(&state, "Sunday");
        std::thread::scope(|scope| {
            let first = scope.spawn(|| import_profile(&state, &valid, None));
            let second = scope.spawn(|| import_profile(&state, &valid, None));
            let results = [first.join().unwrap(), second.join().unwrap()];
            assert_eq!(results.iter().filter(|result| result.is_ok()).count(), 1);
            assert_eq!(results.iter().filter(|result| result.is_err()).count(), 1);
        });
        assert_eq!(
            state.persisted_state.lock().unwrap().named_profiles.len(),
            1
        );
    }

    #[test]
    fn failed_import_disk_commit_does_not_leave_a_phantom_profile() {
        let directory = TestDirectory::new();
        let mut state = directory.state();
        let valid = document(&state, "Sunday");
        let blocking_file = directory.0.join("not-a-folder");
        fs::write(&blocking_file, "unchanged").unwrap();
        state.persistence_path = blocking_file.join("state.json");
        let before = live_state(&state);
        assert!(import_profile(&state, &valid, None).is_err());
        assert!(state
            .persisted_state
            .lock()
            .unwrap()
            .named_profiles
            .is_empty());
        assert_eq!(live_state(&state), before);
        assert_eq!(fs::read_to_string(blocking_file).unwrap(), "unchanged");
    }

    #[test]
    fn exports_the_saved_profile_not_live_controls_to_unique_contained_files() {
        let directory = TestDirectory::new();
        let state = directory.state();
        let name = "../../Sunday";
        state
            .engine
            .parameters
            .channel(0)
            .unwrap()
            .set_gain_linear(0.5);
        save_named_profile(&state, name.into(), None, false).unwrap();
        state
            .persisted_state
            .lock()
            .unwrap()
            .named_profiles
            .get_mut(name)
            .unwrap()
            .engine
            .channels[0]
            .solo = true;
        let before = serde_json::to_value(state.persisted_state.lock().unwrap().clone()).unwrap();
        state
            .engine
            .parameters
            .channel(0)
            .unwrap()
            .set_gain_linear(0.1);
        let first = export_profile(&state, &directory.0, name.into(), None).unwrap();
        let first_bytes = fs::read(&first).unwrap();
        let second = export_profile(&state, &directory.0, name.into(), None).unwrap();
        assert_ne!(first, second);
        assert!(first.is_absolute());
        assert_eq!(
            first.parent(),
            Some(exports_folder(&directory.0).unwrap().as_path())
        );
        assert_eq!(fs::read(first).unwrap(), first_bytes);
        let file: ProfileFile = serde_json::from_slice(&first_bytes).unwrap();
        assert_eq!(file.version, VERSION);
        assert_eq!(file.name, name);
        assert!((file.mix.engine.channels[0].gain_db + 6.0206).abs() < 0.001);
        assert!(!file.mix.engine.channels[0].solo);
        assert_eq!(
            serde_json::to_value(state.persisted_state.lock().unwrap().clone()).unwrap(),
            before
        );
        assert_eq!(
            state.engine.parameters.channel(0).unwrap().gain_linear(),
            0.1
        );
        assert!(!serde_json::to_value(file)
            .unwrap()
            .as_object()
            .unwrap()
            .contains_key("selected_input_device_id"));
    }

    #[test]
    fn export_rejects_missing_profiles_oversized_documents_and_disk_failures() {
        let directory = TestDirectory::new();
        let state = directory.state();
        assert!(export_profile(&state, &directory.0, "Missing".into(), None).is_err());
        save_named_profile(&state, "Sunday".into(), None, false).unwrap();
        let blocking_file = directory.0.join("not-a-folder");
        fs::write(&blocking_file, "unchanged").unwrap();
        assert!(export_profile(&state, &blocking_file, "Sunday".into(), None).is_err());
        assert_eq!(fs::read_to_string(blocking_file).unwrap(), "unchanged");
        state
            .persisted_state
            .lock()
            .unwrap()
            .named_profiles
            .get_mut("Sunday")
            .unwrap()
            .routing
            .channel_routes[0]
            .name = "x".repeat(MAX_BYTES);
        assert!(export_profile(&state, &directory.0, "Sunday".into(), None)
            .unwrap_err()
            .contains("2 MiB"));
        assert!(!directory.0.join("profile-exports").exists());
    }

    #[test]
    fn file_creation_helper_never_overwrites_an_existing_target() {
        let directory = TestDirectory::new();
        let path = directory.0.join("existing.json");
        fs::write(&path, "keep this").unwrap();
        assert_eq!(
            persistence::write_new_file(&path, b"replacement")
                .unwrap_err()
                .kind(),
            ErrorKind::AlreadyExists
        );
        assert_eq!(fs::read_to_string(path).unwrap(), "keep this");
    }

    #[cfg(unix)]
    #[test]
    fn exports_folder_rejects_a_symlink_out_of_the_app_area() {
        let directory = TestDirectory::new();
        let app_data = directory.0.join("app-data");
        let outside = directory.0.join("other-files");
        fs::create_dir(&app_data).unwrap();
        fs::create_dir(&outside).unwrap();
        std::os::unix::fs::symlink(&outside, app_data.join("profile-exports")).unwrap();
        assert!(exports_folder(&app_data).is_err());
        assert_eq!(fs::read_dir(outside).unwrap().count(), 0);
    }
}
