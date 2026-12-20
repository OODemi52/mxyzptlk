use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use mxyzptlk_audio_engine::{EngineStateSnapshot, RoutingSnapshot};
use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::linking::LinkingSnapshot;
use crate::mute_groups::MuteGroupsSnapshot;

mod strip_labels;

const SCHEMA_VERSION: u32 = 2;
const STATE_FILE_NAME: &str = "state-v1.json";
const CURRENT_APP_IDENTIFIER: &str = "com.mxyzptlk.mixer";
const LEGACY_APP_IDENTIFIER: &str = "com.mxyzptlk.app";
static FILE_NONCE: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MixProfile {
    pub engine: EngineStateSnapshot,
    #[serde(with = "strip_labels")]
    pub routing: RoutingSnapshot,
    #[serde(default)]
    pub linking: LinkingSnapshot,
    #[serde(default)]
    pub mute_groups: MuteGroupsSnapshot,
    pub updated_at_epoch_ms: u64,
}

impl MixProfile {
    pub(crate) fn clear_solos(&mut self) -> bool {
        let mut changed = false;

        for channel in &mut self.engine.channels {
            changed |= channel.solo;
            channel.solo = false;
        }
        for bus in &mut self.engine.buses {
            changed |= bus.solo;
            bus.solo = false;
        }

        changed
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PersistedState {
    pub schema_version: u32,
    #[serde(default)]
    pub selected_input_device_id: Option<String>,
    #[serde(default)]
    pub selected_output_device_id: Option<String>,
    #[serde(default)]
    pub selected_monitor_device_id: Option<String>,
    #[serde(default)]
    pub profiles: HashMap<String, MixProfile>,
    #[serde(default)]
    pub last_session: Option<MixProfile>,
    #[serde(default)]
    pub named_profiles: HashMap<String, MixProfile>,
}

impl Default for PersistedState {
    fn default() -> Self {
        Self {
            schema_version: SCHEMA_VERSION,
            selected_input_device_id: None,
            selected_output_device_id: None,
            selected_monitor_device_id: None,
            profiles: HashMap::new(),
            last_session: None,
            named_profiles: HashMap::new(),
        }
    }
}

impl PersistedState {
    pub(crate) fn disarm_devices(&mut self) {
        self.selected_input_device_id = None;
        self.selected_output_device_id = None;
        self.selected_monitor_device_id = None;
    }
}

pub fn state_file_path(app_handle: &tauri::AppHandle) -> Result<PathBuf, String> {
    let config_dir = app_handle
        .path()
        .app_config_dir()
        .map_err(|error| error.to_string())?;
    Ok(config_dir.join(STATE_FILE_NAME))
}

pub fn migrate_legacy_app_state(new_path: &Path) -> Result<bool, String> {
    if new_path.exists() || backup_path(new_path).exists() {
        return Ok(false);
    }

    let Some(legacy_path) = legacy_state_file_path(new_path) else {
        return Ok(false);
    };
    let Some(mut state) = load_state_for_copy(&legacy_path)? else {
        return Ok(false);
    };

    // Re-check immediately before the write so an already-started second
    // instance cannot normally replace state created under the new identity.
    if new_path.exists() || backup_path(new_path).exists() {
        return Ok(false);
    }

    // A previous application identity is a source of mixes, not permission
    // to reconnect hardware. Save this way even if startup is interrupted.
    state.disarm_devices();
    save(new_path, &state)?;
    tracing::info!(
        from = %legacy_path.display(),
        to = %new_path.display(),
        "Copied mixer state from the legacy application identity"
    );
    Ok(true)
}

/// Verify the actual mix before any migration or autosave can replace a good
/// backup. Only an explicit, valid primary session may reconnect devices.
pub(crate) fn load_for_startup(
    path: &Path,
    validate: impl Fn(&MixProfile) -> Result<(), String>,
) -> (PersistedState, Option<&'static str>) {
    let backup = backup_path(path);
    let mut library: Option<PersistedState> = None;
    let mut found = false;
    for (candidate, from_backup) in [(path, false), (backup.as_path(), true)] {
        let file = match load_state_file(candidate) {
            Ok(file) => file,
            Err(LoadError::NotFound) => continue,
            Err(error) => {
                found = true;
                handle_load_error(candidate, error, "mixer state");
                continue;
            }
        };
        found = true;
        let mut state = file.state;
        let checked = state
            .last_session
            .as_ref()
            .ok_or_else(|| "missing last mixer session".to_string())
            .and_then(&validate);
        if let Err(error) = checked {
            tracing::warn!(%error, path = %candidate.display(), "Preserving unusable mixer session for recovery");
            quarantine_invalid_file(candidate);
            // Preserve the latest named profiles even if the live mix failed.
            state.last_session = None;
            library.get_or_insert(state);
            continue;
        }

        let warning = if from_backup {
            if let Some(mut current) = library {
                current.last_session = state.last_session;
                state = current;
            }
            Some("Backup mix restored · devices off")
        } else if file.legacy {
            Some("Older mix restored · devices off")
        } else {
            None
        };
        if warning.is_some() {
            state.disarm_devices();
        }
        if file.changed || warning.is_some() {
            if let Err(error) = save(path, &state) {
                tracing::warn!(%error, path = %path.display(), "Failed to persist recovered mixer state");
            }
        }
        return (state, warning);
    }

    let mut state = library.unwrap_or_default();
    state.disarm_devices();
    (state, found.then_some("Mix unavailable · outputs muted"))
}

#[cfg(test)]
pub fn load_or_default(path: &Path) -> PersistedState {
    load_for_startup(path, |_| Ok(())).0
}

pub fn save(path: &Path, state: &PersistedState) -> Result<(), String> {
    let parent = parent_directory(path);
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;

    let mut state = state.clone();
    state.schema_version = SCHEMA_VERSION;
    clear_all_solos(&mut state);
    let json = serde_json::to_vec_pretty(&state).map_err(|error| error.to_string())?;
    let temp_path = unique_sibling_path(path, "tmp");
    let temp_guard = TemporaryFile::new(temp_path.clone());
    write_synced_file(&temp_path, &json)?;

    if path.exists() {
        match fs::read(path) {
            Ok(previous_json) if is_supported_state(&previous_json) => {
                replace_backup(path, &previous_json)?;
            }
            Ok(_) => {
                tracing::warn!(
                    path = %path.display(),
                    "Existing mixer state is invalid; retaining the previous backup"
                );
            }
            Err(error) => {
                return Err(format!(
                    "failed to read existing mixer state before replacement: {error}"
                ));
            }
        }
    }

    fs::rename(&temp_path, path).map_err(|error| error.to_string())?;
    drop(temp_guard);
    sync_parent_directory(parent);

    Ok(())
}

pub fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Debug)]
enum LoadError {
    NotFound,
    Read(io::Error),
    InvalidJson(serde_json::Error),
    UnsupportedSchema(u32),
}

struct StateFile {
    state: PersistedState,
    changed: bool,
    legacy: bool,
}

fn load_state_file(path: &Path) -> Result<StateFile, LoadError> {
    let bytes = fs::read(path).map_err(|error| {
        if error.kind() == io::ErrorKind::NotFound {
            LoadError::NotFound
        } else {
            LoadError::Read(error)
        }
    })?;
    let mut state =
        serde_json::from_slice::<PersistedState>(&bytes).map_err(LoadError::InvalidJson)?;

    let legacy = match state.schema_version {
        SCHEMA_VERSION => false,
        1 => {
            tracing::info!(path = %path.display(), "Migrated persisted mixer state from schema 1 to schema 2");
            true
        }
        version => return Err(LoadError::UnsupportedSchema(version)),
    };

    // Device-bound profiles only describe a schema-one session. When a
    // current file loses last_session, prefer the actual previous save over
    // a possibly years-old device profile still present in the library.
    if legacy && state.last_session.is_none() {
        state.last_session = state
            .selected_input_device_id
            .as_ref()
            .and_then(|device_id| state.profiles.get(device_id))
            .cloned()
            .or_else(|| {
                state
                    .profiles
                    .values()
                    .max_by_key(|profile| profile.updated_at_epoch_ms)
                    .cloned()
            });
    }

    state.schema_version = SCHEMA_VERSION;
    let changed = clear_all_solos(&mut state) || legacy;
    Ok(StateFile {
        state,
        changed,
        legacy,
    })
}

fn legacy_state_file_path(new_path: &Path) -> Option<PathBuf> {
    let current_config_dir = new_path.parent()?;
    if current_config_dir.file_name()?.to_str()? != CURRENT_APP_IDENTIFIER {
        return None;
    }

    Some(
        current_config_dir
            .parent()?
            .join(LEGACY_APP_IDENTIFIER)
            .join(new_path.file_name()?),
    )
}

fn load_state_for_copy(path: &Path) -> Result<Option<PersistedState>, String> {
    let backup = backup_path(path);
    let found = path.exists() || backup.exists();
    if let Some(state) = load_migration_candidate(path, "legacy mixer state")? {
        return Ok(Some(state));
    }

    let saved = load_migration_candidate(&backup, "legacy mixer state backup")?;
    if found && saved.is_none() {
        return Err("No readable legacy mixer state remained".into());
    }
    Ok(saved)
}

fn load_migration_candidate(
    path: &Path,
    description: &str,
) -> Result<Option<PersistedState>, String> {
    match load_state_file(path) {
        Ok(file) => Ok(Some(file.state)),
        Err(LoadError::NotFound) => Ok(None),
        Err(LoadError::Read(error)) => Err(format!(
            "failed to read {description} at {}: {error}",
            path.display()
        )),
        Err(error) => {
            handle_load_error(path, error, description);
            Ok(None)
        }
    }
}

fn handle_load_error(path: &Path, error: LoadError, description: &str) {
    match error {
        LoadError::NotFound => {}
        LoadError::Read(error) => {
            tracing::warn!(%error, path = %path.display(), description, "Failed to read persisted state file");
        }
        LoadError::InvalidJson(error) => {
            tracing::warn!(%error, path = %path.display(), description, "Persisted state file is invalid; preserving it for recovery");
            quarantine_invalid_file(path);
        }
        LoadError::UnsupportedSchema(version) => {
            tracing::warn!(
                version,
                expected = SCHEMA_VERSION,
                path = %path.display(),
                description,
                "Unsupported persisted state schema; preserving it for recovery"
            );
            quarantine_invalid_file(path);
        }
    }
}

fn clear_all_solos(state: &mut PersistedState) -> bool {
    let mut changed = false;
    if let Some(profile) = &mut state.last_session {
        changed |= profile.clear_solos();
    }
    for profile in state.profiles.values_mut() {
        changed |= profile.clear_solos();
    }
    for profile in state.named_profiles.values_mut() {
        changed |= profile.clear_solos();
    }
    changed
}

fn parent_directory(path: &Path) -> &Path {
    path.parent()
        .filter(|parent| !parent.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."))
}

fn backup_path(path: &Path) -> PathBuf {
    let file_name = path
        .file_name()
        .map(|name| name.to_string_lossy())
        .unwrap_or_else(|| STATE_FILE_NAME.into());
    path.with_file_name(format!("{file_name}.bak"))
}

fn unique_sibling_path(path: &Path, label: &str) -> PathBuf {
    let file_name = path
        .file_name()
        .map(|name| name.to_string_lossy())
        .unwrap_or_else(|| STATE_FILE_NAME.into());
    let nonce = FILE_NONCE.fetch_add(1, Ordering::Relaxed);
    path.with_file_name(format!(
        ".{file_name}.{label}-{}-{nonce}",
        std::process::id()
    ))
}

fn write_synced_file(path: &Path, bytes: &[u8]) -> Result<(), String> {
    write_new_file(path, bytes).map_err(|error| error.to_string())
}

/// Write one new file without ever replacing an existing path. Failed writes
/// remove only the file this call successfully created, not collision targets.
pub(crate) fn write_new_file(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = OpenOptions::new().create_new(true).write(true).open(path)?;
    let result = file.write_all(bytes).and_then(|_| file.sync_all());
    drop(file);
    if let Err(error) = result {
        if let Err(cleanup) = fs::remove_file(path) {
            tracing::warn!(%cleanup, path = %path.display(), "Failed to remove incomplete new file");
        }
        return Err(error);
    }
    sync_parent_directory(parent_directory(path));
    Ok(())
}

fn replace_backup(path: &Path, previous_json: &[u8]) -> Result<(), String> {
    let backup_path = backup_path(path);
    let temp_path = unique_sibling_path(path, "backup");
    let temp_guard = TemporaryFile::new(temp_path.clone());
    write_synced_file(&temp_path, previous_json)?;
    fs::rename(&temp_path, &backup_path).map_err(|error| error.to_string())?;
    drop(temp_guard);
    Ok(())
}

fn is_supported_state(bytes: &[u8]) -> bool {
    serde_json::from_slice::<PersistedState>(bytes)
        .map(|state| matches!(state.schema_version, 1 | SCHEMA_VERSION))
        .unwrap_or(false)
}

fn sync_parent_directory(parent: &Path) {
    match fs::File::open(parent).and_then(|directory| directory.sync_all()) {
        Ok(()) => {}
        Err(error) => {
            tracing::warn!(%error, path = %parent.display(), "Failed to sync mixer-state directory metadata");
        }
    }
}

struct TemporaryFile {
    path: PathBuf,
}

impl TemporaryFile {
    fn new(path: PathBuf) -> Self {
        Self { path }
    }
}

impl Drop for TemporaryFile {
    fn drop(&mut self) {
        if let Err(error) = fs::remove_file(&self.path) {
            if error.kind() != io::ErrorKind::NotFound {
                tracing::warn!(%error, path = %self.path.display(), "Failed to clean up temporary mixer-state file");
            }
        }
    }
}

pub(crate) fn quarantine_invalid_file(path: &Path) {
    if !path.exists() {
        return;
    }

    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or(STATE_FILE_NAME);
    let quarantine_path = path.with_file_name(format!(
        "{file_name}.corrupt-{}-{}-{}",
        now_epoch_ms(),
        std::process::id(),
        FILE_NONCE.fetch_add(1, Ordering::Relaxed)
    ));
    if let Err(error) = fs::rename(path, &quarantine_path) {
        tracing::warn!(
            %error,
            from = %path.display(),
            to = %quarantine_path.display(),
            "Failed to preserve invalid persisted state"
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use mxyzptlk_audio_engine::{EngineConfiguration, EngineParameters, RoutingPlan};

    struct TestDirectory(PathBuf);

    impl TestDirectory {
        fn new(label: &str) -> Self {
            let path = std::env::temp_dir().join(format!(
                "mxyzptlk-persistence-{label}-{}-{}",
                std::process::id(),
                FILE_NONCE.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir_all(&path).expect("create test directory");
            Self(path)
        }

        fn state_path(&self) -> PathBuf {
            self.0.join(STATE_FILE_NAME)
        }
    }

    impl Drop for TestDirectory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn profile(updated_at_epoch_ms: u64, solo: bool) -> MixProfile {
        let configuration = EngineConfiguration {
            sample_rate: 48_000,
            block_size: 256,
            channel_count: 2,
            bus_count: 1,
        };
        let parameters = EngineParameters::new(2, 1);
        parameters.channel(0).expect("channel").set_solo(solo);
        parameters.bus(0).expect("bus").set_solo(solo);

        MixProfile {
            engine: EngineStateSnapshot::from_params(configuration, &parameters),
            routing: RoutingPlan::new(2, 1).snapshot(),
            linking: LinkingSnapshot::default(),
            mute_groups: MuteGroupsSnapshot::default(),
            updated_at_epoch_ms,
        }
    }

    fn identity_state_path(directory: &TestDirectory, identifier: &str) -> PathBuf {
        directory.0.join(identifier).join(STATE_FILE_NAME)
    }

    fn write_schema_one_fixture(path: &Path, state: &PersistedState) {
        let mut json = serde_json::to_value(state).expect("serialize schema one fixture");
        let object = json.as_object_mut().expect("state object");
        object.remove("last_session");
        object.remove("named_profiles");
        object.remove("selected_monitor_device_id");
        fs::create_dir_all(path.parent().expect("state parent"))
            .expect("create identity directory");
        fs::write(
            path,
            serde_json::to_vec_pretty(&json).expect("encode schema one fixture"),
        )
        .expect("write schema one fixture");
    }

    #[test]
    fn copies_valid_legacy_identity_state_without_modifying_the_source() {
        let directory = TestDirectory::new("identity-migration");
        let legacy_path = identity_state_path(&directory, LEGACY_APP_IDENTIFIER);
        let new_path = identity_state_path(&directory, CURRENT_APP_IDENTIFIER);
        let mut legacy_state = PersistedState {
            schema_version: 1,
            selected_input_device_id: Some("legacy-device".to_string()),
            ..PersistedState::default()
        };
        legacy_state
            .profiles
            .insert("legacy-device".to_string(), profile(42, true));
        write_schema_one_fixture(&legacy_path, &legacy_state);
        let source_bytes = fs::read(&legacy_path).expect("read legacy source");

        assert!(migrate_legacy_app_state(&new_path).expect("copy legacy state"));
        assert_eq!(
            fs::read(&legacy_path).expect("re-read legacy source"),
            source_bytes,
            "migration retains the legacy source byte-for-byte"
        );

        let migrated: PersistedState =
            serde_json::from_slice(&fs::read(&new_path).expect("read copied state"))
                .expect("decode copied state");
        assert_eq!(migrated.schema_version, SCHEMA_VERSION);
        assert!(migrated.selected_input_device_id.is_none());
        assert_eq!(
            migrated
                .last_session
                .as_ref()
                .expect("migrated last session")
                .updated_at_epoch_ms,
            42
        );
        assert!(migrated
            .last_session
            .as_ref()
            .expect("migrated last session")
            .engine
            .channels
            .iter()
            .all(|channel| !channel.solo));
        assert!(migrated
            .last_session
            .as_ref()
            .expect("migrated last session")
            .engine
            .buses
            .iter()
            .all(|bus| !bus.solo));
    }

    #[test]
    fn legacy_identity_migration_never_overwrites_new_state() {
        let directory = TestDirectory::new("identity-no-overwrite");
        let legacy_path = identity_state_path(&directory, LEGACY_APP_IDENTIFIER);
        let new_path = identity_state_path(&directory, CURRENT_APP_IDENTIFIER);
        let legacy_state = PersistedState {
            last_session: Some(profile(10, false)),
            ..PersistedState::default()
        };
        let new_state = PersistedState {
            last_session: Some(profile(20, false)),
            ..PersistedState::default()
        };
        save(&legacy_path, &legacy_state).expect("save legacy state");
        save(&new_path, &new_state).expect("save new state");

        assert!(!migrate_legacy_app_state(&new_path).expect("skip identity migration"));

        let retained = load_or_default(&new_path);
        assert_eq!(
            retained
                .last_session
                .expect("retained new session")
                .updated_at_epoch_ms,
            20
        );
    }

    #[test]
    fn current_backup_takes_precedence_over_a_legacy_app_identity() {
        let directory = TestDirectory::new("identity-current-backup");
        let legacy = identity_state_path(&directory, LEGACY_APP_IDENTIFIER);
        let path = identity_state_path(&directory, CURRENT_APP_IDENTIFIER);
        let mut state = PersistedState {
            last_session: Some(profile(10, false)),
            selected_output_device_id: Some("old-program".into()),
            ..PersistedState::default()
        };
        save(&legacy, &state).unwrap();
        state.last_session = Some(profile(20, false));
        save(&backup_path(&path), &state).unwrap();

        assert!(!migrate_legacy_app_state(&path).unwrap());
        let (saved, warning) = load_for_startup(&path, |_| Ok(()));
        assert!(warning.unwrap().contains("Backup"));
        assert!(saved.selected_output_device_id.is_none());
        assert_eq!(saved.last_session.unwrap().updated_at_epoch_ms, 20);
    }

    #[test]
    fn legacy_identity_migration_uses_a_valid_backup_after_a_corrupt_primary() {
        let directory = TestDirectory::new("identity-backup");
        let legacy_path = identity_state_path(&directory, LEGACY_APP_IDENTIFIER);
        let new_path = identity_state_path(&directory, CURRENT_APP_IDENTIFIER);
        let first = PersistedState {
            last_session: Some(profile(10, false)),
            ..PersistedState::default()
        };
        save(&legacy_path, &first).expect("save first legacy state");
        let second = PersistedState {
            last_session: Some(profile(20, false)),
            ..PersistedState::default()
        };
        save(&legacy_path, &second).expect("save second legacy state");
        fs::write(&legacy_path, b"{ definitely not json").expect("corrupt legacy primary");

        assert!(migrate_legacy_app_state(&new_path).expect("recover legacy backup"));

        let migrated = load_or_default(&new_path);
        assert_eq!(
            migrated
                .last_session
                .expect("backup-derived session")
                .updated_at_epoch_ms,
            10
        );
        let legacy_directory = legacy_path.parent().expect("legacy directory");
        assert!(fs::read_dir(legacy_directory)
            .expect("read legacy directory")
            .filter_map(Result::ok)
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .any(|name| name.starts_with("state-v1.json.corrupt-")));
    }

    #[test]
    fn migrates_schema_one_to_a_device_independent_last_session() {
        let directory = TestDirectory::new("migration");
        let path = directory.state_path();
        let selected_profile = profile(10, true);
        let newest_profile = profile(20, false);
        let mut state = PersistedState {
            schema_version: 1,
            selected_input_device_id: Some("selected-device".to_string()),
            ..PersistedState::default()
        };
        state
            .profiles
            .insert("selected-device".to_string(), selected_profile);
        state
            .profiles
            .insert("newer-device".to_string(), newest_profile);

        let mut json = serde_json::to_value(&state).expect("serialize schema one fixture");
        let object = json.as_object_mut().expect("state object");
        object.remove("last_session");
        object.remove("named_profiles");
        object.remove("selected_monitor_device_id");
        fs::write(
            &path,
            serde_json::to_vec_pretty(&json).expect("encode schema one fixture"),
        )
        .expect("write schema one fixture");

        let (migrated, warning) = load_for_startup(&path, |_| Ok(()));
        assert!(warning.unwrap().contains("Older"));
        assert!(migrated.selected_input_device_id.is_none());

        assert_eq!(migrated.schema_version, SCHEMA_VERSION);
        assert_eq!(
            migrated
                .last_session
                .as_ref()
                .expect("last session")
                .updated_at_epoch_ms,
            10,
            "the selected schema-one device wins over a merely newer device"
        );
        assert!(migrated
            .last_session
            .as_ref()
            .expect("last session")
            .engine
            .channels
            .iter()
            .all(|channel| !channel.solo));
        assert!(migrated
            .last_session
            .as_ref()
            .expect("last session")
            .engine
            .buses
            .iter()
            .all(|bus| !bus.solo));

        let on_disk: PersistedState =
            serde_json::from_slice(&fs::read(&path).expect("read migrated state"))
                .expect("decode migrated state");
        assert_eq!(on_disk.schema_version, SCHEMA_VERSION);
        assert!(on_disk.last_session.is_some());
        assert!(
            backup_path(&path).exists(),
            "the schema-one source is backed up"
        );
    }

    #[test]
    fn uses_the_newest_legacy_profile_when_the_selected_device_has_no_profile() {
        let directory = TestDirectory::new("migration-fallback");
        let path = directory.state_path();
        let mut state = PersistedState {
            schema_version: 1,
            selected_input_device_id: Some("missing-device".to_string()),
            ..PersistedState::default()
        };
        state
            .profiles
            .insert("older".to_string(), profile(10, false));
        state
            .profiles
            .insert("newer".to_string(), profile(20, false));
        fs::write(
            &path,
            serde_json::to_vec_pretty(&state).expect("encode state"),
        )
        .expect("write state");

        let migrated = load_or_default(&path);

        assert_eq!(
            migrated
                .last_session
                .expect("last session")
                .updated_at_epoch_ms,
            20
        );
    }

    #[test]
    fn missing_current_session_does_not_overwrite_a_real_backup_with_a_legacy_device_profile() {
        let directory = TestDirectory::new("missing-current");
        let path = directory.state_path();
        let mut state = PersistedState {
            last_session: Some(profile(20, false)),
            selected_input_device_id: Some("card".into()),
            ..PersistedState::default()
        };
        save(&path, &state).unwrap();
        state.last_session = None;
        state.profiles.insert("card".into(), profile(10, false));
        save(&path, &state).unwrap();

        let (saved, warning) = load_for_startup(&path, |_| Ok(()));
        assert!(warning.unwrap().contains("Backup"));
        assert!(saved.selected_input_device_id.is_none());
        assert_eq!(saved.last_session.unwrap().updated_at_epoch_ms, 20);
        assert_eq!(saved.profiles["card"].updated_at_epoch_ms, 10);
    }

    #[test]
    fn quarantines_a_corrupt_primary_and_recovers_the_backup() {
        let directory = TestDirectory::new("recovery");
        let path = directory.state_path();
        let first = PersistedState {
            last_session: Some(profile(10, false)),
            ..PersistedState::default()
        };
        save(&path, &first).expect("save first state");

        let mut second = first.clone();
        second.last_session = Some(profile(20, false));
        save(&path, &second).expect("save second state");
        fs::write(&path, b"{ definitely not json").expect("corrupt primary");

        let recovered = load_or_default(&path);

        assert_eq!(
            recovered
                .last_session
                .expect("recovered last session")
                .updated_at_epoch_ms,
            10
        );
        let names: Vec<_> = fs::read_dir(&directory.0)
            .expect("read test directory")
            .map(|entry| {
                entry
                    .expect("directory entry")
                    .file_name()
                    .to_string_lossy()
                    .into_owned()
            })
            .collect();
        assert!(names
            .iter()
            .any(|name| name.starts_with("state-v1.json.corrupt-")));
        let restored: PersistedState =
            serde_json::from_slice(&fs::read(&path).expect("read restored primary"))
                .expect("decode restored primary");
        assert_eq!(
            restored
                .last_session
                .expect("restored session")
                .updated_at_epoch_ms,
            10
        );
    }

    #[test]
    fn atomic_save_keeps_the_previous_state_as_a_synced_backup() {
        let directory = TestDirectory::new("atomic-save");
        let path = directory.state_path();
        let first = PersistedState {
            last_session: Some(profile(10, false)),
            ..PersistedState::default()
        };
        save(&path, &first).expect("save first state");

        let mut second = first.clone();
        second.last_session = Some(profile(20, false));
        save(&path, &second).expect("save second state");

        let primary: PersistedState =
            serde_json::from_slice(&fs::read(&path).expect("read primary"))
                .expect("decode primary");
        let backup: PersistedState =
            serde_json::from_slice(&fs::read(backup_path(&path)).expect("read backup"))
                .expect("decode backup");
        assert_eq!(
            primary
                .last_session
                .expect("primary session")
                .updated_at_epoch_ms,
            20
        );
        assert_eq!(
            backup
                .last_session
                .expect("backup session")
                .updated_at_epoch_ms,
            10
        );

        let leftover_temp = fs::read_dir(&directory.0)
            .expect("read test directory")
            .filter_map(Result::ok)
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .any(|name| {
                name.starts_with('.') && (name.contains(".tmp-") || name.contains(".backup-"))
            });
        assert!(
            !leftover_temp,
            "atomic writes clean up sibling temporary files"
        );
    }

    #[test]
    fn a_failed_replacement_cleans_up_its_same_directory_temp_file() {
        let directory = TestDirectory::new("failed-save");
        let target_directory = directory.0.join("not-a-state-file");
        fs::create_dir(&target_directory).expect("create replacement target directory");

        assert!(save(&target_directory, &PersistedState::default()).is_err());

        let leftover_temp = fs::read_dir(&directory.0)
            .expect("read test directory")
            .filter_map(Result::ok)
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .any(|name| name.starts_with(".not-a-state-file.tmp-"));
        assert!(!leftover_temp);
    }
}
