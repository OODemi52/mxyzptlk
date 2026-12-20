use crate::app_state::AppState;
use mxyzptlk_audio_engine::{BusType, ChorusSnapshot, DelaySnapshot, ReverbSnapshot};
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Effect {
    Reverb,
    Delay,
    Chorus,
}

#[derive(Deserialize)]
#[serde(tag = "kind", content = "settings", rename_all = "snake_case")]
pub enum EffectSettings {
    Reverb(ReverbSnapshot),
    Delay(DelaySnapshot),
    Chorus(ChorusSnapshot),
}

pub fn set_effect(state: &AppState, effect: EffectSettings) -> Result<(), String> {
    let (index, enabled, valid) = match &effect {
        EffectSettings::Reverb(v) => (v.bus_index, v.enabled, v.valid_controls()),
        EffectSettings::Delay(v) => (v.bus_index, v.enabled, v.valid_controls()),
        EffectSettings::Chorus(v) => (v.bus_index, v.enabled, v.valid_controls()),
    };
    if !valid || index >= state.engine.configuration.bus_count {
        return Err("Effect settings are outside their supported ranges.".into());
    }
    let _profile = state
        .profile_lock
        .lock()
        .map_err(|_| "Mixer state unavailable.")?;
    let routing = state
        .engine
        .routing
        .read()
        .map_err(|_| "Routing unavailable.")?;
    if enabled && routing.buses.get(index).is_none_or(|bus| bus.to_master) {
        return Err("Prepare the send bus before enabling this return.".into());
    }
    let parameters = &state.engine.parameters;
    let mut update = parameters.prepare_update().map_err(str::to_string)?;
    update.begin();
    match effect {
        EffectSettings::Reverb(value) => parameters.reverb().apply(&value),
        EffectSettings::Delay(value) => parameters.delay().apply(&value),
        EffectSettings::Chorus(value) => parameters.chorus().apply(&value),
    }
    Ok(())
}

/// The chosen bus has already been saved by the settings gesture. Check it
/// again after draining writes, so a stale confirmation never reroutes a bus.
pub fn prepare_effect_bus(
    state: &AppState,
    effect: Effect,
    bus_index: usize,
) -> Result<(), String> {
    let _profile = state
        .profile_lock
        .lock()
        .map_err(|_| "Mixer state unavailable.")?;
    let parameters = &state.engine.parameters;
    let (current, enabled, name) = match effect {
        Effect::Reverb => (
            parameters.reverb().bus_index(),
            parameters.reverb().enabled(),
            "Reverb Send",
        ),
        Effect::Delay => (
            parameters.delay().bus_index(),
            parameters.delay().enabled(),
            "Delay Send",
        ),
        Effect::Chorus => (
            parameters.chorus().bus_index(),
            parameters.chorus().enabled(),
            "Chorus Send",
        ),
    };
    if enabled {
        return Err("Bypass the return before preparing its bus.".into());
    }
    if current != bus_index {
        return Err("The selected effect bus changed. Check the routing and try again.".into());
    }
    if super::linking::linked_bus_partner(state, bus_index).is_some() {
        return Err("Choose an unlinked bus for the effect send.".into());
    }
    let mut routing = state
        .engine
        .routing
        .write()
        .map_err(|_| "Routing unavailable.")?;
    let mut update = parameters.prepare_update().map_err(str::to_string)?;
    let bus = routing
        .buses
        .get_mut(bus_index)
        .ok_or("Send bus is unavailable.")?;
    update.begin();
    bus.to_master = false;
    bus.bus_type = BusType::Aux;
    if bus.name.trim().is_empty() || bus.name == format!("Bus {}", bus_index + 1) {
        bus.name = name.into();
    }
    // Publish routing before ending the transaction.
    drop(routing);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::persistence::PersistedState;
    use mxyzptlk_audio_engine::{BusId, EngineConfiguration};
    use std::path::PathBuf;

    #[test]
    fn preparing_the_confirmed_bus_never_enables_or_reroutes_other_returns() {
        let state = AppState::new(
            EngineConfiguration {
                sample_rate: 48000,
                block_size: 256,
                channel_count: 2,
                bus_count: 16,
            },
            PathBuf::new(),
            PersistedState::default(),
        );
        state
            .engine
            .routing
            .write()
            .unwrap()
            .set_bus_to_master(BusId(14), true)
            .unwrap();
        let request = || {
            serde_json::from_str::<EffectSettings>(
                r#"{"kind":"delay","settings":{"enabled":true,"bus_index":14,"time_ms":385.0}}"#,
            )
            .unwrap()
        };
        assert!(set_effect(&state, request()).is_err());
        assert!(prepare_effect_bus(&state, Effect::Delay, 15).is_err());
        assert!(state.engine.routing.read().unwrap().buses[14].to_master);
        prepare_effect_bus(&state, Effect::Delay, 14).unwrap();
        assert!(!state.engine.routing.read().unwrap().buses[14].to_master);
        assert!(!state.engine.parameters.delay().enabled());
        set_effect(&state, request()).unwrap();
        assert_eq!(state.engine.parameters.delay().time_ms(), 385.0);
        assert!(state.engine.parameters.delay().enabled());
        assert!(!state.engine.parameters.reverb().enabled());
        assert!(!state.engine.parameters.chorus().enabled());
        assert!(prepare_effect_bus(&state, Effect::Delay, 14).is_err());
    }
}
