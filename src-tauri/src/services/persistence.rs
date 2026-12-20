use mxyzptlk_audio_engine::{
    BusId, ChannelSource, EngineConfiguration, EngineHandle, EngineParameters, EngineStateSnapshot,
    RoutingPlan, RoutingSnapshot,
};
use serde::Serialize;
use std::thread;
use std::time::Duration;
use tauri::Manager;

use crate::app_state::AppState;
use crate::linking::LinkingState;
use crate::mute_groups::MuteGroupsState;
use crate::persistence::{self, MixProfile, PersistedState};

const AUTOSAVE_INTERVAL: Duration = Duration::from_secs(2);

#[derive(Clone, Debug, Serialize, serde::Deserialize)]
pub struct ProfileSummary {
    pub name: String,
    pub updated_at_epoch_ms: u64,
}

pub fn start_autosave(app_handle: &tauri::AppHandle) {
    let app_handle = app_handle.clone();
    let spawn_result = thread::Builder::new()
        .name("mxyzptlk-autosave".to_string())
        .spawn(move || {
            let mut last_fingerprint = Vec::new();
            loop {
                thread::sleep(AUTOSAVE_INTERVAL);
                let state = app_handle.state::<AppState>();
                match autosave_if_changed(state.inner(), &mut last_fingerprint) {
                    Ok(_) => {}
                    Err(error) => tracing::warn!(%error, "Background mixer-state autosave failed"),
                }
            }
        });

    if let Err(error) = spawn_result {
        tracing::error!(%error, "Failed to start mixer-state autosave");
    }
}

pub fn save_active_profile(state: &AppState) -> Result<(), String> {
    let _profile = state
        .profile_lock
        .lock()
        .map_err(|_| "profile lock poisoned".to_string())?;
    if state.playback.active() {
        return Ok(());
    }
    let profile = capture_profile_locked(state, persistence::now_epoch_ms())?;
    persist_last_session(state, profile)
}

fn autosave_if_changed(state: &AppState, last_fingerprint: &mut Vec<u8>) -> Result<bool, String> {
    // Hold the barrier from capture through the disk commit. Otherwise a slow
    // autosave can overwrite a profile recalled after its snapshot was taken.
    let _profile = state
        .profile_lock
        .lock()
        .map_err(|_| "profile lock poisoned".to_string())?;
    // Remixing is a separate working mix. A crash or quit during playback must
    // not replace the live service setup restored on the next launch.
    if state.playback.active() {
        return Ok(false);
    }
    let mut profile = capture_profile_locked(state, 0)?;
    let fingerprint = serde_json::to_vec(&profile).map_err(|error| error.to_string())?;
    if fingerprint == *last_fingerprint {
        return Ok(false);
    }

    profile.updated_at_epoch_ms = persistence::now_epoch_ms();
    persist_last_session(state, profile)?;
    *last_fingerprint = fingerprint;
    Ok(true)
}

fn persist_last_session(state: &AppState, mut profile: MixProfile) -> Result<(), String> {
    profile.clear_solos();
    update_persisted_state(state, move |persisted| {
        persisted.last_session = Some(profile);
        Ok(())
    })
}

pub(super) fn update_persisted_state<T>(
    state: &AppState,
    update: impl FnOnce(&mut PersistedState) -> Result<T, String>,
) -> Result<T, String> {
    let mut current = state
        .persisted_state
        .lock()
        .map_err(|_| "persisted state lock poisoned".to_string())?;
    let mut updated = current.clone();
    let result = update(&mut updated)?;
    persistence::save(&state.persistence_path, &updated)?;
    *current = updated;
    Ok(result)
}

/// Capture mixer settings and labels without device choices or solo selections.
/// This also provides the settings snapshot stored alongside a recording.
pub fn capture_profile(state: &AppState) -> Result<MixProfile, String> {
    let _profile = state
        .profile_lock
        .lock()
        .map_err(|_| "profile lock poisoned".to_string())?;
    capture_profile_locked(state, persistence::now_epoch_ms())
}

fn capture_profile_locked(
    state: &AppState,
    updated_at_epoch_ms: u64,
) -> Result<MixProfile, String> {
    let engine_snapshot =
        EngineStateSnapshot::from_params(state.engine.configuration, &state.engine.parameters);
    let routing_snapshot = state
        .engine
        .routing
        .read()
        .map_err(|_| "routing lock poisoned".to_string())?
        .snapshot();
    let linking_snapshot = {
        let linking = state
            .linking
            .lock()
            .map_err(|_| "linking lock poisoned".to_string())?;
        linking.snapshot()
    };
    let mute_groups_snapshot = {
        let mute_groups = state
            .mute_groups
            .lock()
            .map_err(|_| "mute groups lock poisoned".to_string())?;
        mute_groups.snapshot()
    };

    let mut profile = MixProfile {
        engine: engine_snapshot,
        routing: routing_snapshot,
        linking: linking_snapshot,
        mute_groups: mute_groups_snapshot,
        updated_at_epoch_ms,
    };
    profile.clear_solos();
    Ok(profile)
}

pub fn restore_profile_for_device(_state: &AppState, device_id: &str) -> Result<bool, String> {
    // Schema 1 tied mixes to hardware identifiers. Schema 2 migrates the most
    // recent mix into `last_session`; changing or reconnecting hardware must not
    // silently replace the operator's current mix.
    tracing::debug!(%device_id, "Skipping legacy device-bound profile recall");
    Ok(false)
}

pub fn restore_last_session(state: &AppState) -> Result<bool, String> {
    let _profile = state
        .profile_lock
        .lock()
        .map_err(|_| "profile lock poisoned".to_string())?;
    let profile = state
        .persisted_state
        .lock()
        .map_err(|_| "persisted state lock poisoned".to_string())?
        .last_session
        .clone();

    let Some(profile) = profile else {
        return Ok(false);
    };

    apply_profile(state, &profile, false)?;
    Ok(true)
}

pub fn list_named_profiles(state: &AppState) -> Result<Vec<ProfileSummary>, String> {
    let persisted = state
        .persisted_state
        .lock()
        .map_err(|_| "persisted state lock poisoned".to_string())?;
    let mut profiles: Vec<_> = persisted
        .named_profiles
        .iter()
        .map(|(name, profile)| ProfileSummary {
            name: name.clone(),
            updated_at_epoch_ms: profile.updated_at_epoch_ms,
        })
        .collect();
    profiles.sort_by_key(|profile| profile.name.to_lowercase());
    Ok(profiles)
}

const PROFILE_CHANGED: &str = "This profile changed. Review the saved profiles and try again.";

fn checked_profile<'a>(
    persisted: &'a PersistedState,
    name: &str,
    expected: Option<u64>,
) -> Result<&'a MixProfile, String> {
    let saved = persisted
        .named_profiles
        .get(name)
        .ok_or_else(|| format!("profile not found: {name}"))?;
    if expected.is_some_and(|stamp| stamp != saved.updated_at_epoch_ms) {
        return Err(PROFILE_CHANGED.into());
    }
    Ok(saved)
}

pub(super) fn saved_profile(
    state: &AppState,
    name: String,
    expected: Option<u64>,
) -> Result<MixProfile, String> {
    let name = validate_profile_name(name)?;
    let persisted = state
        .persisted_state
        .lock()
        .map_err(|_| "persisted state lock poisoned".to_string())?;
    checked_profile(&persisted, &name, expected).cloned()
}

pub fn save_named_profile(
    state: &AppState,
    name: String,
    expected: Option<u64>,
    create_only: bool,
) -> Result<(), String> {
    let name = validate_profile_name(name)?;
    let _profile = state
        .profile_lock
        .lock()
        .map_err(|_| "profile lock poisoned".to_string())?;
    let mut profile = capture_profile_locked(state, persistence::now_epoch_ms())?;
    let save_last_session = !state.playback.active();
    update_persisted_state(state, move |persisted| {
        if create_only && persisted.named_profiles.contains_key(&name) {
            return Err(PROFILE_CHANGED.into());
        }
        if let Some(stamp) = expected {
            checked_profile(persisted, &name, Some(stamp))?;
            profile.updated_at_epoch_ms = profile.updated_at_epoch_ms.max(stamp.saturating_add(1));
        }
        if save_last_session {
            persisted.last_session = Some(profile.clone());
        }
        persisted.named_profiles.insert(name, profile);
        Ok(())
    })
}

pub fn load_named_profile(
    state: &AppState,
    name: String,
    expected: Option<u64>,
) -> Result<(), String> {
    let profile = saved_profile(state, name, expected)?;
    recall_profile(state, &profile)
}

pub enum ProfileNameChange {
    Duplicate,
    Rename,
}

// Name edits operate on the saved mix. No live capture, recall, device
// selection or last-session write occurs, even when remixing a recording.
pub fn change_profile_name(
    state: &AppState,
    source: ProfileSummary,
    name: String,
    change: ProfileNameChange,
) -> Result<(), String> {
    let name = validate_profile_name(name)?;
    let old_name = validate_profile_name(source.name)?;
    update_persisted_state(state, move |persisted| {
        if persisted.named_profiles.contains_key(&name) {
            return Err(format!(
                "A profile named \"{name}\" already exists. Choose a different name."
            ));
        }
        let mut profile =
            checked_profile(persisted, &old_name, Some(source.updated_at_epoch_ms))?.clone();
        if matches!(change, ProfileNameChange::Rename) {
            persisted.named_profiles.remove(&old_name);
        }
        profile.updated_at_epoch_ms = persistence::now_epoch_ms();
        persisted.named_profiles.insert(name, profile);
        Ok(())
    })
}

/// Recall a recording's mixer settings using the same safeguards as a named
/// profile. The physical input, program, and monitor devices are not changed.
pub fn recall_profile(state: &AppState, profile: &MixProfile) -> Result<(), String> {
    let _profile = state
        .profile_lock
        .lock()
        .map_err(|_| "profile lock poisoned".to_string())?;
    apply_profile(state, profile, !state.playback.active())
}

/// Switch to a recording's mix or back to the captured live mix without changing
/// the restart state. The playback owner saves the live setup before entering.
pub fn apply_playback_profile(state: &AppState, profile: &MixProfile) -> Result<(), String> {
    let _profile = state
        .profile_lock
        .lock()
        .map_err(|_| "profile lock poisoned".to_string())?;
    apply_profile(state, profile, false)
}

pub fn delete_named_profile(
    state: &AppState,
    name: String,
    expected: Option<u64>,
) -> Result<(), String> {
    let name = validate_profile_name(name)?;
    update_persisted_state(state, move |persisted| {
        checked_profile(persisted, &name, expected)?;
        persisted.named_profiles.remove(&name);
        Ok(())
    })
}

fn apply_profile(state: &AppState, profile: &MixProfile, persist: bool) -> Result<(), String> {
    validate_profile(state, profile)?;

    let plan = routing_plan(state.engine.configuration, &profile.routing);
    let configuration = state.engine.configuration;
    let mut next_linking = LinkingState::new(configuration.channel_count, configuration.bus_count);
    next_linking.apply_snapshot(&profile.linking);
    let mut next_mute_groups =
        MuteGroupsState::new(configuration.channel_count, configuration.bus_count);
    next_mute_groups.apply_snapshot(&profile.mute_groups);
    let channel_mutes = next_mute_groups.effective_channel_mutes();
    let bus_mutes = next_mute_groups.effective_bus_mutes();

    // Acquire every fallible control-side lock before changing live state. The
    // audio callback uses the routing mirror and never takes these locks.
    let mut routing = state
        .engine
        .routing
        .write()
        .map_err(|_| "routing lock poisoned".to_string())?;
    let mut linking = state
        .linking
        .lock()
        .map_err(|_| "linking lock poisoned".to_string())?;
    let mut mute_groups = state
        .mute_groups
        .lock()
        .map_err(|_| "mute groups lock poisoned".to_string())?;
    let mut update = state.engine.parameters.prepare_update()?;

    if persist {
        let mut saved = profile.clone();
        saved.updated_at_epoch_ms = persistence::now_epoch_ms();
        persist_last_session(state, saved)?;
    }

    // No fallible operations follow the disk commit. In particular, a disk
    // failure must leave the currently heard mix and solo selection unchanged.
    // The callback keeps its previous preallocated snapshot until the complete
    // parameter + routing update is published. It never waits for this guard.
    update.begin();
    apply_engine_state(&state.engine.parameters, &profile.engine);
    *routing = plan;
    *linking = next_linking;
    *mute_groups = next_mute_groups;
    for (index, muted) in channel_mutes.into_iter().enumerate() {
        if let Some(channel) = state.engine.parameters.channel(index) {
            channel.set_group_muted(muted);
        }
    }
    for (index, muted) in bus_mutes.into_iter().enumerate() {
        if let Some(bus) = state.engine.parameters.bus(index) {
            bus.set_group_muted(muted);
        }
    }
    // Routing publishes when its guard drops. Keep the mix revision odd until
    // that publication and the metadata replacement are both complete.
    drop(routing);
    drop(linking);
    drop(mute_groups);
    drop(update);
    Ok(())
}

pub(crate) fn validate_profile(state: &AppState, profile: &MixProfile) -> Result<(), String> {
    validate_engine_profile(&state.engine, profile)
}

fn validate_engine_profile(engine: &EngineHandle, profile: &MixProfile) -> Result<(), String> {
    let expected = engine.configuration;
    if profile.engine.channels.len() != expected.channel_count
        || profile.engine.buses.len() != expected.bus_count
    {
        return Err(format!(
            "profile has {} channels and {} buses; this mixer requires {} channels and {} buses",
            profile.engine.channels.len(),
            profile.engine.buses.len(),
            expected.channel_count,
            expected.bus_count,
        ));
    }
    let mix = &profile.engine;
    // These controls store linear gain internally. Unlike processing controls,
    // the DSP accepts any positive gain, so enforce the desk's actual travel
    // before reading values into a parameter block. The input inspector has
    // supported +60 dB trim since v0.1.0 even though the strip stops at +24.
    validate_gain(mix.master_gain_db, 12.0)?;
    validate_gain(mix.monitor_gain_db, 12.0)?;
    for channel in &mix.channels {
        validate_gain(channel.input_gain_db, 60.0)?;
        validate_gain(channel.gain_db, 12.0)?;
    }
    for bus in &mix.buses {
        validate_gain(bus.gain_db, 12.0)?;
    }
    // Never let a file increase its own send limit above the mixer's unity
    // maximum, even if all of its sends currently appear to fit that limit.
    if profile
        .routing
        .buses
        .iter()
        .any(|bus| !(0.0..=1.0).contains(&bus.max_send_gain))
        || profile
            .routing
            .channel_routes
            .iter()
            .flat_map(|route| &route.sends)
            .any(|send| !(0.0..=1.0).contains(&send.level))
    {
        return Err("Profile contains an invalid bus send gain.".into());
    }
    if (mix.reverb.enabled && mix.reverb.bus_index >= expected.bus_count)
        || (mix.delay.enabled && mix.delay.bus_index >= expected.bus_count)
        || (mix.chorus.enabled && mix.chorus.bus_index >= expected.bus_count)
    {
        return Err("Profile effect uses an unavailable bus.".into());
    }

    // Exercise the engine's processing limits off the live path. A clamped
    // threshold, pan, EQ, limiter or return would change the imported sound.
    // Allocate only from the running mixer geometry, never a file's counts.
    let scratch = EngineParameters::new(expected.channel_count, expected.bus_count);
    apply_engine_state(&scratch, mix);
    let mut checked = EngineStateSnapshot::from_params(expected, &scratch);
    if checked.master_limiter_threshold_db != mix.master_limiter_threshold_db
        || checked.reverb != mix.reverb
        || checked.delay != mix.delay
        || checked.chorus != mix.chorus
    {
        return Err("Profile contains invalid limiter or effects settings.".into());
    }
    // Gains were checked above and may round during dB conversion. Solos are
    // intentionally cleared on recall and must not invalidate an older file.
    for (index, (after, before)) in checked.channels.iter_mut().zip(&mix.channels).enumerate() {
        after.input_gain_db = before.input_gain_db;
        after.gain_db = before.gain_db;
        after.solo = before.solo;
        if after != before {
            return Err(format!(
                "Profile contains invalid channel {} processing.",
                index + 1
            ));
        }
    }
    for (index, (after, before)) in checked.buses.iter_mut().zip(&mix.buses).enumerate() {
        after.gain_db = before.gain_db;
        after.solo = before.solo;
        if after != before {
            return Err(format!(
                "Profile contains invalid bus {} processing.",
                index + 1
            ));
        }
    }
    Ok(())
}

fn validate_gain(db: f32, max_db: f32) -> Result<(), String> {
    // EngineStateSnapshot reports silence as -100 dB. Allow f32 rounding at
    // either endpoint of the linear -> dB conversion on older Macs.
    const ROUNDING_DB: f32 = 0.0001;
    if !(-100.0 - ROUNDING_DB..=max_db + ROUNDING_DB).contains(&db) {
        return Err(format!(
            "Profile gain must be between -100 and +{max_db} dB."
        ));
    }
    Ok(())
}

/// Set up a separate export engine. This must not be used to bypass the live
/// mix transaction: it intentionally has no AppState, device, or disk effects.
pub(crate) fn configure_offline_engine(
    engine: &EngineHandle,
    profile: &MixProfile,
) -> Result<(), String> {
    validate_engine_profile(engine, profile)?;
    let mut routing = engine
        .routing
        .write()
        .map_err(|_| "routing lock poisoned".to_string())?;
    let mut groups = MuteGroupsState::new(
        engine.configuration.channel_count,
        engine.configuration.bus_count,
    );
    groups.apply_snapshot(&profile.mute_groups);
    let mut update = engine.parameters.prepare_update()?;
    update.begin();
    apply_engine_state(&engine.parameters, &profile.engine);
    *routing = routing_plan(engine.configuration, &profile.routing);
    for (channel, muted) in engine
        .parameters
        .channels()
        .iter()
        .zip(groups.effective_channel_mutes())
    {
        channel.set_group_muted(muted);
    }
    for (bus, muted) in engine
        .parameters
        .buses()
        .iter()
        .zip(groups.effective_bus_mutes())
    {
        bus.set_group_muted(muted);
    }
    drop(routing);
    drop(update);
    Ok(())
}

pub(super) fn validate_profile_name(name: String) -> Result<String, String> {
    let name = name.trim().to_string();
    if name.is_empty() {
        return Err("profile name cannot be empty".to_string());
    }
    if name.chars().count() > 64 {
        return Err("profile name must be 64 characters or fewer".to_string());
    }
    if name.chars().any(char::is_control) {
        return Err("profile name cannot contain control characters".to_string());
    }
    Ok(name)
}

pub fn set_selected_input_device(
    state: &AppState,
    device_id: Option<String>,
) -> Result<(), String> {
    update_persisted_state(state, move |persisted| {
        persisted.selected_input_device_id = device_id;
        Ok(())
    })
}

pub fn set_selected_output_device(
    state: &AppState,
    device_id: Option<String>,
) -> Result<(), String> {
    update_persisted_state(state, move |persisted| {
        persisted.selected_output_device_id = device_id;
        Ok(())
    })
}

pub fn set_selected_monitor_device(
    state: &AppState,
    device_id: Option<String>,
) -> Result<(), String> {
    update_persisted_state(state, move |persisted| {
        persisted.selected_monitor_device_id = device_id;
        Ok(())
    })
}

fn apply_engine_state(parameters: &EngineParameters, snapshot: &EngineStateSnapshot) {
    parameters.reverb().apply(&snapshot.reverb);
    parameters.delay().apply(&snapshot.delay);
    parameters.chorus().apply(&snapshot.chorus);
    for (channel_index, channel_snapshot) in snapshot.channels.iter().enumerate() {
        let Some(channel) = parameters.channel(channel_index) else {
            break;
        };

        channel.set_input_gain_linear(db_to_linear(channel_snapshot.input_gain_db));
        channel.set_gain_linear(db_to_linear(channel_snapshot.gain_db));
        channel.set_muted(channel_snapshot.muted);
        // Solo/PFL/AFL selection is operator-monitoring state and must never be
        // restored into a new session or profile recall.
        channel.set_solo(false);
        channel.set_pan(channel_snapshot.pan);
        channel.set_polarity_inverted(channel_snapshot.polarity_inverted);

        channel
            .compressor()
            .set_enabled(channel_snapshot.compressor_enabled);
        channel
            .compressor()
            .set_threshold_db(channel_snapshot.compressor_threshold_db);
        channel
            .compressor()
            .set_ratio(channel_snapshot.compressor_ratio);
        channel
            .compressor()
            .set_attack_ms(channel_snapshot.compressor_attack_ms);
        channel
            .compressor()
            .set_release_ms(channel_snapshot.compressor_release_ms);
        channel
            .compressor()
            .set_makeup_db(channel_snapshot.compressor_makeup_db);
        channel
            .compressor()
            .set_detector_mode(channel_snapshot.compressor_detector_mode);
        channel
            .compressor()
            .set_knee_db(channel_snapshot.compressor_knee_db);
        channel
            .compressor()
            .set_sidechain_hpf_hz(channel_snapshot.compressor_sidechain_hpf_hz);

        channel
            .expander()
            .set_enabled(channel_snapshot.expander_enabled);
        channel
            .expander()
            .set_threshold_db(channel_snapshot.expander_threshold_db);
        channel
            .expander()
            .set_ratio(channel_snapshot.expander_ratio);
        channel
            .expander()
            .set_attack_ms(channel_snapshot.expander_attack_ms);
        channel
            .expander()
            .set_hold_ms(channel_snapshot.expander_hold_ms);
        channel
            .expander()
            .set_release_ms(channel_snapshot.expander_release_ms);
        channel
            .expander()
            .set_range_db(channel_snapshot.expander_range_db);
        channel
            .expander()
            .set_detector_mode(channel_snapshot.expander_detector_mode);
        channel
            .expander()
            .set_sidechain_hpf_hz(channel_snapshot.expander_sidechain_hpf_hz);

        for (band_index, band_snapshot) in channel_snapshot.eq_bands.iter().enumerate() {
            let Some(eq_band) = channel.eq_band(band_index) else {
                break;
            };
            eq_band.set_enabled(band_snapshot.enabled);
            eq_band.set_band_type(band_snapshot.band_type);
            eq_band.set_frequency_hz(band_snapshot.frequency_hz);
            eq_band.set_gain_db(band_snapshot.gain_db);
            eq_band.set_q(band_snapshot.q);
        }
    }

    for (bus_index, bus_snapshot) in snapshot.buses.iter().enumerate() {
        let Some(bus) = parameters.bus(bus_index) else {
            break;
        };

        bus.set_gain_linear(db_to_linear(bus_snapshot.gain_db));
        bus.set_muted(bus_snapshot.muted);
        bus.set_solo(false);
        bus.set_pan(bus_snapshot.pan);
        bus.set_polarity_inverted(bus_snapshot.polarity_inverted);

        bus.compressor()
            .set_enabled(bus_snapshot.compressor_enabled);
        bus.compressor()
            .set_threshold_db(bus_snapshot.compressor_threshold_db);
        bus.compressor().set_ratio(bus_snapshot.compressor_ratio);
        bus.compressor()
            .set_attack_ms(bus_snapshot.compressor_attack_ms);
        bus.compressor()
            .set_release_ms(bus_snapshot.compressor_release_ms);
        bus.compressor()
            .set_makeup_db(bus_snapshot.compressor_makeup_db);
        bus.compressor()
            .set_detector_mode(bus_snapshot.compressor_detector_mode);
        bus.compressor()
            .set_knee_db(bus_snapshot.compressor_knee_db);
        bus.compressor()
            .set_sidechain_hpf_hz(bus_snapshot.compressor_sidechain_hpf_hz);

        bus.expander().set_enabled(bus_snapshot.expander_enabled);
        bus.expander()
            .set_threshold_db(bus_snapshot.expander_threshold_db);
        bus.expander().set_ratio(bus_snapshot.expander_ratio);
        bus.expander()
            .set_attack_ms(bus_snapshot.expander_attack_ms);
        bus.expander().set_hold_ms(bus_snapshot.expander_hold_ms);
        bus.expander()
            .set_release_ms(bus_snapshot.expander_release_ms);
        bus.expander().set_range_db(bus_snapshot.expander_range_db);
        bus.expander()
            .set_detector_mode(bus_snapshot.expander_detector_mode);
        bus.expander()
            .set_sidechain_hpf_hz(bus_snapshot.expander_sidechain_hpf_hz);

        for (band_index, band_snapshot) in bus_snapshot.eq_bands.iter().enumerate() {
            let Some(eq_band) = bus.eq_band(band_index) else {
                break;
            };
            eq_band.set_enabled(band_snapshot.enabled);
            eq_band.set_band_type(band_snapshot.band_type);
            eq_band.set_frequency_hz(band_snapshot.frequency_hz);
            eq_band.set_gain_db(band_snapshot.gain_db);
            eq_band.set_q(band_snapshot.q);
        }
    }

    parameters
        .master()
        .set_gain_linear(db_to_linear(snapshot.master_gain_db));
    parameters.master().set_muted(snapshot.master_muted);
    parameters
        .master()
        .set_limiter_threshold_db(snapshot.master_limiter_threshold_db);
    parameters.monitor().set_solo_mode(snapshot.solo_mode);
    parameters
        .monitor()
        .set_gain_linear(db_to_linear(snapshot.monitor_gain_db));
    parameters.monitor().set_muted(snapshot.monitor_muted);
}

fn routing_plan(configuration: EngineConfiguration, snapshot: &RoutingSnapshot) -> RoutingPlan {
    let expected_channels = configuration.channel_count;
    let expected_buses = configuration.bus_count;

    let mut plan = RoutingPlan::new(expected_channels, expected_buses);

    for bus_index in 0..expected_buses.min(snapshot.buses.len()) {
        let source_bus = &snapshot.buses[bus_index];
        let target_bus = &mut plan.buses[bus_index];
        target_bus.name = if source_bus.name.trim().is_empty() {
            format!("Bus {}", bus_index + 1)
        } else {
            source_bus.name.clone()
        };
        target_bus.color = source_bus.color;
        target_bus.icon = source_bus.icon;
        target_bus.bus_type = source_bus.bus_type;
        target_bus.max_send_gain = source_bus.max_send_gain.max(0.0);
        target_bus.to_master = source_bus.to_master;
    }

    for channel_index in 0..expected_channels.min(snapshot.channel_routes.len()) {
        let source_route = &snapshot.channel_routes[channel_index];
        let target_route = &mut plan.channel_routes[channel_index];
        target_route.name = if source_route.name.trim().is_empty() {
            format!("Channel {}", channel_index + 1)
        } else {
            source_route.name.clone()
        };
        target_route.color = source_route.color;
        target_route.icon = source_route.icon;
        target_route.to_master = source_route.to_master;

        for bus_index in 0..expected_buses.min(source_route.sends.len()) {
            let source_send = source_route.sends[bus_index];
            let max_send_gain = plan.buses[bus_index].max_send_gain;
            let target_send = &mut target_route.sends[bus_index];
            target_send.bus = BusId(bus_index);
            target_send.enabled = source_send.enabled;
            target_send.tap_point = source_send.tap_point;
            target_send.level = source_send.level.clamp(0.0, max_send_gain);
        }
    }

    for (channel_index, source) in plan.channel_sources.iter_mut().enumerate() {
        *source = snapshot
            .channel_sources
            .get(channel_index)
            .copied()
            .unwrap_or_else(|| ChannelSource::default_for_channel(channel_index));
    }

    plan
}

fn db_to_linear(db: f32) -> f32 {
    if db.is_finite() {
        10.0_f32.powf(db / 20.0).max(0.0)
    } else {
        1.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::linking::LinkingSnapshot;
    use crate::mute_groups::MuteGroupsSnapshot;
    use mxyzptlk_audio_engine::{EngineConfiguration, EngineParameters};
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEST_NONCE: AtomicU64 = AtomicU64::new(0);

    struct TestDirectory(PathBuf);

    impl TestDirectory {
        fn new(label: &str) -> Self {
            let path = std::env::temp_dir().join(format!(
                "mxyzptlk-service-persistence-{label}-{}-{}",
                std::process::id(),
                TEST_NONCE.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir_all(&path).expect("create test directory");
            Self(path)
        }

        fn state_path(&self) -> PathBuf {
            self.0.join("state-v1.json")
        }
    }

    impl Drop for TestDirectory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn configuration() -> EngineConfiguration {
        EngineConfiguration {
            sample_rate: 48_000,
            block_size: 256,
            channel_count: 2,
            bus_count: 1,
        }
    }

    fn profile(gain_linear: f32, solo: bool, updated_at_epoch_ms: u64) -> MixProfile {
        let configuration = configuration();
        let parameters = EngineParameters::new(2, 1);
        parameters
            .channel(0)
            .expect("channel")
            .set_gain_linear(gain_linear);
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

    fn assert_close(actual: f32, expected: f32) {
        assert!(
            (actual - expected).abs() < 0.000_1,
            "expected {expected}, got {actual}"
        );
    }

    #[test]
    fn named_profile_crud_trims_names_and_never_restores_solos() {
        let directory = TestDirectory::new("named-crud");
        let state = AppState::new(
            configuration(),
            directory.state_path(),
            PersistedState::default(),
        );
        let channel = state.engine.parameters.channel(0).expect("channel");
        channel.set_gain_linear(0.5);
        channel.set_solo(true);

        save_named_profile(&state, "  Sunday  ".to_string(), None, false)
            .expect("save named profile");
        let summaries = list_named_profiles(&state).expect("list named profiles");
        assert_eq!(summaries.len(), 1);
        assert_eq!(summaries[0].name, "Sunday");
        let saved = state
            .persisted_state
            .lock()
            .expect("persisted state")
            .named_profiles
            .get("Sunday")
            .cloned()
            .expect("saved profile");
        assert!(!saved.engine.channels[0].solo);

        channel.set_gain_linear(0.1);
        channel.set_solo(true);
        load_named_profile(&state, "Sunday".to_string(), None).expect("load named profile");
        assert_close(channel.gain_linear(), 0.5);
        assert!(!channel.solo());

        delete_named_profile(&state, " Sunday ".to_string(), None).expect("delete named profile");
        assert!(list_named_profiles(&state)
            .expect("list named profiles")
            .is_empty());
        assert!(delete_named_profile(&state, "Sunday".to_string(), None).is_err());
    }

    #[test]
    fn duplicate_then_rename_copies_only_the_saved_profile_and_preserves_extended_labels() {
        let directory = TestDirectory::new("name-edits");
        let state = AppState::new(
            configuration(),
            directory.state_path(),
            PersistedState::default(),
        );
        let channel = state.engine.parameters.channel(0).unwrap();
        channel.set_gain_linear(0.5);
        {
            let mut routing = state.engine.routing.write().unwrap();
            routing.channel_routes[0].name = "iEM L".into();
            routing.channel_routes[0].color = mxyzptlk_audio_engine::StripColor::Mint;
            routing.channel_routes[0].icon = mxyzptlk_audio_engine::StripIcon::InEar;
        }
        save_named_profile(&state, "Sunday".into(), None, true).unwrap();
        let source = list_named_profiles(&state).unwrap().pop().unwrap();
        channel.set_gain_linear(0.125);
        state.engine.routing.write().unwrap().channel_routes[0].name = "Live".into();
        save_active_profile(&state).unwrap();
        let before = persistence::load_or_default(&state.persistence_path);
        change_profile_name(
            &state,
            source.clone(),
            "  Sunday copy  ".into(),
            ProfileNameChange::Duplicate,
        )
        .unwrap();
        let copy = list_named_profiles(&state)
            .unwrap()
            .into_iter()
            .find(|item| item.name == "Sunday copy")
            .unwrap();
        change_profile_name(&state, copy, "Choir".into(), ProfileNameChange::Rename).unwrap();
        let after = persistence::load_or_default(&state.persistence_path);
        assert_eq!(after.named_profiles.len(), 2);
        assert_eq!(
            after.named_profiles["Sunday"].updated_at_epoch_ms,
            source.updated_at_epoch_ms
        );
        let mut duplicate = after.named_profiles["Choir"].clone();
        duplicate.updated_at_epoch_ms = source.updated_at_epoch_ms;
        assert_eq!(
            serde_json::to_value(duplicate).unwrap(),
            serde_json::to_value(&before.named_profiles["Sunday"]).unwrap()
        );
        assert_eq!(
            serde_json::to_value(after.last_session).unwrap(),
            serde_json::to_value(before.last_session).unwrap()
        );
        assert_close(channel.gain_linear(), 0.125);
        assert_eq!(
            state.engine.routing.read().unwrap().channel_routes[0].name,
            "Live"
        );
    }

    #[test]
    fn profile_operations_reject_collisions_and_stale_rows_before_mutating() {
        let directory = TestDirectory::new("stale-name");
        let state = AppState::new(
            configuration(),
            directory.state_path(),
            PersistedState::default(),
        );
        save_named_profile(&state, "Sunday".into(), None, true).unwrap();
        let source = list_named_profiles(&state).unwrap().pop().unwrap();
        let stamp = Some(source.updated_at_epoch_ms);
        assert!(save_named_profile(&state, source.name.clone(), None, true).is_err());
        save_named_profile(&state, "Choir".into(), None, true).unwrap();
        for change in [ProfileNameChange::Duplicate, ProfileNameChange::Rename] {
            assert!(change_profile_name(&state, source.clone(), " Choir ".into(), change).is_err());
        }
        save_named_profile(&state, source.name.clone(), stamp, false).unwrap();
        let before = fs::read(&state.persistence_path).unwrap();
        assert!(change_profile_name(
            &state,
            source.clone(),
            "New".into(),
            ProfileNameChange::Rename
        )
        .is_err());
        assert!(save_named_profile(&state, source.name.clone(), stamp, false).is_err());
        assert!(load_named_profile(&state, source.name.clone(), stamp).is_err());
        assert!(delete_named_profile(&state, source.name, stamp).is_err());
        assert_eq!(fs::read(&state.persistence_path).unwrap(), before);
        assert_eq!(list_named_profiles(&state).unwrap().len(), 2);
    }

    #[test]
    fn named_profile_update_is_not_committed_in_memory_when_disk_save_fails() {
        let directory = TestDirectory::new("transaction");
        let blocking_file = directory.0.join("not-a-directory");
        fs::write(&blocking_file, b"block directory creation").expect("write blocking file");
        let state = AppState::new(
            configuration(),
            blocking_file.join("state-v1.json"),
            PersistedState::default(),
        );

        assert!(save_named_profile(&state, "Sunday".to_string(), None, false).is_err());
        assert!(state
            .persisted_state
            .lock()
            .expect("persisted state")
            .named_profiles
            .is_empty());

        let source = ProfileSummary {
            name: "Sunday".into(),
            updated_at_epoch_ms: 3,
        };
        state
            .persisted_state
            .lock()
            .unwrap()
            .named_profiles
            .insert("Sunday".into(), profile(1.0, false, 3));
        assert!(
            change_profile_name(&state, source, "Choir".into(), ProfileNameChange::Rename).is_err()
        );
        let saved = list_named_profiles(&state).unwrap();
        assert_eq!(saved.len(), 1);
        assert_eq!(saved[0].name, "Sunday");
    }

    #[test]
    fn a_failed_recall_leaves_the_live_mix_and_last_session_unchanged() {
        let directory = TestDirectory::new("recall-disk-failure");
        let blocking_file = directory.0.join("not-a-directory");
        fs::write(&blocking_file, b"block directory creation").expect("write blocking file");
        let mut persisted = PersistedState {
            last_session: Some(profile(0.25, false, 10)),
            ..PersistedState::default()
        };
        persisted
            .named_profiles
            .insert("Sunday".to_string(), profile(0.75, false, 20));
        let state = AppState::new(
            configuration(),
            blocking_file.join("state-v1.json"),
            persisted,
        );
        let channel = state.engine.parameters.channel(0).expect("channel");
        channel.set_gain_linear(0.25);
        channel.set_solo(true);

        assert!(load_named_profile(&state, "Sunday".to_string(), None).is_err());
        assert_close(channel.gain_linear(), 0.25);
        assert!(channel.solo());
        let persisted = state.persisted_state.lock().expect("persisted state");
        assert_close(
            db_to_linear(
                persisted
                    .last_session
                    .as_ref()
                    .expect("last session")
                    .engine
                    .channels[0]
                    .gain_db,
            ),
            0.25,
        );
    }

    #[test]
    fn incompatible_profiles_are_rejected_before_live_or_disk_changes() {
        let directory = TestDirectory::new("incompatible-profile");
        let state = AppState::new(
            configuration(),
            directory.state_path(),
            PersistedState::default(),
        );
        let channel = state.engine.parameters.channel(0).expect("channel");
        channel.set_gain_linear(0.25);

        let mut incomplete = profile(0.75, false, 10);
        incomplete.engine.channels.pop();
        assert!(recall_profile(&state, &incomplete).is_err());
        assert_close(channel.gain_linear(), 0.25);
        assert!(!directory.state_path().exists());

        let mut missing_eq = profile(0.75, false, 10);
        missing_eq.engine.channels[0].eq_bands.pop();
        assert!(recall_profile(&state, &missing_eq).is_err());
        assert_close(channel.gain_linear(), 0.25);
        assert!(!directory.state_path().exists());
    }

    #[test]
    fn invalid_profile_numbers_are_rejected_before_changing_the_mix() {
        let directory = TestDirectory::new("invalid-profile-values");
        let state = AppState::new(
            configuration(),
            directory.state_path(),
            PersistedState::default(),
        );
        let channel = state.engine.parameters.channel(0).expect("channel");
        channel.set_gain_linear(0.25);
        for invalid in 0..4 {
            let mut saved = profile(0.75, false, 10);
            match invalid {
                0 => saved.engine.channels[0].eq_bands[0].frequency_hz = f32::NAN,
                1 => saved.engine.buses[0].expander_ratio = f32::INFINITY,
                2 => saved.routing.channel_routes[0].sends[0].level = f32::NAN,
                _ => saved.engine.master_gain_db = f32::MAX,
            }
            assert!(recall_profile(&state, &saved).is_err());
            assert_close(channel.gain_linear(), 0.25);
            assert!(!directory.state_path().exists());
        }
    }

    #[test]
    fn all_recall_locks_are_acquired_before_changing_the_mix() {
        let directory = TestDirectory::new("recall-lock-failure");
        let state = AppState::new(
            configuration(),
            directory.state_path(),
            PersistedState::default(),
        );
        let channel = state.engine.parameters.channel(0).expect("channel");
        channel.set_gain_linear(0.25);
        thread::scope(|scope| {
            let worker = scope.spawn(|| {
                let _guard = state.mute_groups.lock().expect("mute groups");
                panic!("poison the final recall lock");
            });
            assert!(worker.join().is_err());
        });

        assert!(recall_profile(&state, &profile(0.75, false, 10)).is_err());
        assert_close(channel.gain_linear(), 0.25);
        assert!(!directory.state_path().exists());
    }

    #[test]
    fn autosave_waits_for_the_profile_barrier_before_capturing() {
        let directory = TestDirectory::new("autosave-barrier");
        let state = AppState::new(
            configuration(),
            directory.state_path(),
            PersistedState::default(),
        );
        let barrier = state.profile_lock.lock().expect("profile lock");
        let channel = state.engine.parameters.channel(0).expect("channel");
        channel.set_gain_linear(0.25);

        thread::scope(|scope| {
            let (started_sender, started_receiver) = std::sync::mpsc::channel();
            let (saved_sender, saved_receiver) = std::sync::mpsc::channel();
            let state = &state;
            let worker = scope.spawn(move || {
                started_sender.send(()).expect("report worker start");
                let result = autosave_if_changed(state, &mut Vec::new());
                saved_sender.send(result).expect("report autosave result");
            });
            started_receiver.recv().expect("worker start");
            assert!(saved_receiver
                .recv_timeout(Duration::from_millis(30))
                .is_err());
            channel.set_gain_linear(0.75);
            drop(barrier);
            assert!(saved_receiver
                .recv_timeout(Duration::from_secs(2))
                .expect("autosave result")
                .expect("autosave"));
            worker.join().expect("autosave worker");
        });

        let saved = persistence::load_or_default(&directory.state_path())
            .last_session
            .expect("last session");
        assert_close(db_to_linear(saved.engine.channels[0].gain_db), 0.75);
    }

    #[test]
    fn capture_for_recording_keeps_labels_but_does_not_change_monitoring() {
        let directory = TestDirectory::new("recording-snapshot");
        let state = AppState::new(
            configuration(),
            directory.state_path(),
            PersistedState::default(),
        );
        state
            .engine
            .routing
            .write()
            .expect("routing")
            .channel_routes[0]
            .name = "Vocal".to_string();
        state
            .engine
            .parameters
            .channel(0)
            .expect("channel")
            .set_solo(true);

        let captured = capture_profile(&state).expect("capture profile");
        assert_eq!(captured.routing.channel_routes[0].name, "Vocal");
        assert!(!captured.engine.channels[0].solo);
        assert!(state.engine.parameters.channel(0).expect("channel").solo());
        assert!(!directory.state_path().exists());
    }

    #[test]
    fn playback_and_named_remixes_do_not_replace_the_live_restart_state() {
        let directory = TestDirectory::new("playback-live-state");
        let state = AppState::new(
            configuration(),
            directory.state_path(),
            PersistedState::default(),
        );
        let channel = state.engine.parameters.channel(0).expect("channel");
        channel.set_gain_linear(0.5);
        save_named_profile(&state, "Alternate".into(), None, false).expect("save alternate");
        channel.set_gain_linear(0.25);
        save_active_profile(&state).expect("save live setup");
        let live = capture_profile(&state).expect("capture live setup");

        state.playback.set_active_for_test(true);
        apply_playback_profile(&state, &profile(0.75, true, 20)).expect("apply recording mix");
        assert_close(channel.gain_linear(), 0.75);
        assert!(!channel.solo());
        save_active_profile(&state).expect("skip playback on close");
        assert!(!autosave_if_changed(&state, &mut Vec::new()).expect("skip playback autosave"));
        save_named_profile(&state, "Remix".into(), None, false).expect("save named remix");
        load_named_profile(&state, "Alternate".into(), None).expect("recall during playback");
        assert_close(channel.gain_linear(), 0.5);
        recall_profile(&state, &profile(0.875, false, 30)).expect("recall another playback mix");

        let saved = persistence::load_or_default(&directory.state_path());
        assert_close(
            db_to_linear(saved.last_session.expect("live restart").engine.channels[0].gain_db),
            0.25,
        );
        assert_close(
            db_to_linear(saved.named_profiles["Remix"].engine.channels[0].gain_db),
            0.75,
        );

        apply_playback_profile(&state, &live).expect("restore live mix before leaving playback");
        state.playback.set_active_for_test(false);
        save_active_profile(&state).expect("save restored live mix");
        assert_close(channel.gain_linear(), 0.25);
    }

    #[test]
    fn offline_engine_configuration_includes_routing_and_effective_group_mutes() {
        let config = configuration();
        let (_control, input) = mxyzptlk_audio_engine::input_swap_channel(config);
        let engine = mxyzptlk_audio_engine::Engine::new(config, input);
        let handle = engine.handle();
        let mut saved = profile(0.5, true, 10);
        saved.routing.channel_routes[0].to_master = false;
        saved.engine.channels[0].pan = -0.5;
        let mut groups = MuteGroupsState::new(config.channel_count, config.bus_count);
        groups
            .set_channel_member(0, 0, true)
            .expect("channel member");
        groups.set_bus_member(0, 0, true).expect("bus member");
        groups.set_active(0, true).expect("activate group");
        saved.mute_groups = groups.snapshot();

        configure_offline_engine(&handle, &saved).expect("configure export engine");
        let channel = handle.parameters.channel(0).expect("channel");
        assert_close(channel.gain_linear(), 0.5);
        assert_close(channel.pan(), -0.5);
        assert!(channel.group_muted());
        assert!(!channel.solo());
        assert!(handle.parameters.bus(0).expect("bus").group_muted());
        assert!(!handle.routing.read().expect("routing").channel_routes[0].to_master);
    }

    #[test]
    fn last_session_is_device_independent_and_solos_are_not_recalled() {
        let directory = TestDirectory::new("device-independent");
        let mut persisted = PersistedState {
            last_session: Some(profile(0.5, true, 20)),
            ..PersistedState::default()
        };
        persisted
            .profiles
            .insert("legacy-device".to_string(), profile(0.1, true, 10));
        let state = AppState::new(configuration(), directory.state_path(), persisted);
        let channel = state.engine.parameters.channel(0).expect("channel");

        assert!(restore_last_session(&state).expect("restore last session"));
        assert_close(channel.gain_linear(), 0.5);
        assert!(!channel.solo());
        assert!(!restore_profile_for_device(&state, "legacy-device").expect("skip device profile"));
        assert_close(channel.gain_linear(), 0.5);
    }

    #[test]
    fn autosave_writes_only_when_persistable_mix_state_changes() {
        let directory = TestDirectory::new("autosave");
        let state = AppState::new(
            configuration(),
            directory.state_path(),
            PersistedState::default(),
        );
        let mut fingerprint = Vec::new();

        assert!(autosave_if_changed(&state, &mut fingerprint).expect("first autosave"));
        assert!(!autosave_if_changed(&state, &mut fingerprint).expect("unchanged autosave"));
        assert!(state
            .persisted_state
            .lock()
            .expect("persisted state")
            .profiles
            .is_empty());

        let channel = state.engine.parameters.channel(0).expect("channel");
        channel.set_solo(true);
        assert!(!autosave_if_changed(&state, &mut fingerprint).expect("solo-only autosave"));
        channel.set_gain_linear(0.5);
        assert!(autosave_if_changed(&state, &mut fingerprint).expect("changed autosave"));
        assert!(!autosave_if_changed(&state, &mut fingerprint).expect("settled autosave"));

        let on_disk = persistence::load_or_default(&directory.state_path());
        let last_session = on_disk.last_session.expect("last session");
        assert_close(db_to_linear(last_session.engine.channels[0].gain_db), 0.5);
        assert!(!last_session.engine.channels[0].solo);
    }

    #[test]
    fn profile_names_have_simple_bounded_validation() {
        assert_eq!(
            validate_profile_name("  Sunday  ".to_string()).expect("valid name"),
            "Sunday"
        );
        assert!(validate_profile_name("  ".to_string()).is_err());
        assert!(validate_profile_name("line\nbreak".to_string()).is_err());
        assert!(validate_profile_name("a".repeat(65)).is_err());
    }
}
