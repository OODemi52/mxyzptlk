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
    let feed = routing.buses.get(index).ok_or("Send bus is unavailable.")?;
    let parameters = &state.engine.parameters;
    let mut update = parameters.prepare_update().map_err(str::to_string)?;
    if enabled && feed.to_master {
        // Older mixes can already have audible Reverb on a direct bus.
        // Keep its rack controls editable under the same rule as a Library
        // tone recall. Never enable it or move it onto another direct bus.
        let existing = parameters.reverb().snapshot();
        if !matches!(effect, EffectSettings::Reverb(_))
            || !existing.enabled
            || existing.bus_index != index
        {
            return Err("Prepare the send bus before enabling this return.".into());
        }
    }
    update.begin();
    match effect {
        EffectSettings::Reverb(value) => parameters.reverb().apply(&value),
        EffectSettings::Delay(value) => parameters.delay().apply(&value),
        EffectSettings::Chorus(value) => parameters.chorus().apply(&value),
    }
    Ok(())
}

// Presets may only change tone. Check the exact live return the operator saw
// (including bypass, level and feed) before publishing all tone fields together.
#[derive(Deserialize)]
#[serde(
    tag = "effect",
    content = "settings",
    rename_all = "snake_case",
    deny_unknown_fields
)]
pub enum Tone {
    Reverb {
        decay_seconds: f32,
        damping: f32,
    },
    Delay {
        time_ms: f32,
        feedback: f32,
        width: f32,
    },
    Chorus {
        rate_hz: f32,
        depth_ms: f32,
        width: f32,
    },
}

pub fn apply_effect_tone(
    state: &AppState,
    expected: EffectSettings,
    change: Tone,
) -> Result<(), String> {
    let _profile = state
        .profile_lock
        .lock()
        .map_err(|_| "Mixer state unavailable.")?;
    let parameters = &state.engine.parameters;
    let mut update = parameters.prepare_update().map_err(str::to_string)?;
    let changed = "The return changed after preview. Review the effect again.";
    let invalid = "Effect preset outside supported ranges.";
    match (expected, change) {
        (
            EffectSettings::Reverb(v),
            Tone::Reverb {
                decay_seconds,
                damping,
            },
        ) if v == parameters.reverb().snapshot() => {
            let next = ReverbSnapshot {
                decay_seconds,
                damping,
                ..v
            };
            if !next.valid_controls() {
                return Err(invalid.into());
            }
            update.begin();
            parameters.reverb().apply(&next);
        }
        (
            EffectSettings::Delay(v),
            Tone::Delay {
                time_ms,
                feedback,
                width,
            },
        ) if v == parameters.delay().snapshot() => {
            let next = DelaySnapshot {
                time_ms,
                feedback,
                width,
                ..v
            };
            if !next.valid_controls() {
                return Err(invalid.into());
            }
            update.begin();
            parameters.delay().apply(&next);
        }
        (
            EffectSettings::Chorus(v),
            Tone::Chorus {
                rate_hz,
                depth_ms,
                width,
            },
        ) if v == parameters.chorus().snapshot() => {
            let next = ChorusSnapshot {
                rate_hz,
                depth_ms,
                width,
                ..v
            };
            if !next.valid_controls() {
                return Err(invalid.into());
            }
            update.begin();
            parameters.chorus().apply(&next);
        }
        _ => return Err(changed.into()),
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

    #[test]
    fn legacy_direct_reverb_can_be_adjusted_but_never_enabled_or_moved_to_a_direct_bus() {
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
        let slot = state.engine.parameters.reverb();
        let live = ReverbSnapshot {
            enabled: true,
            bus_index: 1,
            ..ReverbSnapshot::default()
        };
        let rack = |value| set_effect(&state, EffectSettings::Reverb(value));
        let tone = |expected| {
            apply_effect_tone(
                &state,
                EffectSettings::Reverb(expected),
                Tone::Reverb {
                    decay_seconds: 3.2,
                    damping: 0.38,
                },
            )
        };
        assert!(rack(live).is_err());
        assert!(tone(live).is_err());
        assert!(!slot.enabled());

        slot.apply(&live); // A previously saved mix on a direct bus.
        let adjusted = ReverbSnapshot {
            return_gain_db: -18.0,
            decay_seconds: 0.7,
            damping: 0.64,
            ..live
        };
        rack(adjusted).unwrap();
        assert_eq!(slot.snapshot(), adjusted);
        assert!(tone(live).is_err());
        let moved = ReverbSnapshot {
            bus_index: 2,
            ..adjusted
        };
        assert!(rack(moved).is_err());
        assert!(tone(moved).is_err());
        tone(adjusted).unwrap();
        let expected = ReverbSnapshot {
            decay_seconds: 3.2,
            damping: 0.38,
            ..adjusted
        };
        assert_eq!(slot.snapshot(), expected);
        assert!(state.engine.routing.read().unwrap().buses[1].to_master);
        rack(ReverbSnapshot {
            enabled: false,
            ..expected
        })
        .unwrap();
        assert!(rack(expected).is_err());
        assert!(tone(expected).is_err());
        assert!(!slot.enabled());
    }

    #[test]
    fn return_presets_keep_feed_level_and_bypass_and_reject_stale_or_invalid_changes() {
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
        let delay = state.engine.parameters.delay();
        let live = DelaySnapshot {
            bus_index: 1,
            enabled: true,
            return_gain_db: -23.5,
            ..DelaySnapshot::default()
        };
        delay.apply(&live);
        let sound = |feedback| Tone::Delay {
            time_ms: 550.0,
            feedback,
            width: 0.5,
        };
        assert!(apply_effect_tone(&state, EffectSettings::Delay(live), sound(1.1)).is_err());
        assert!(apply_effect_tone(
            &state,
            EffectSettings::Delay(live),
            Tone::Reverb {
                decay_seconds: 1.0,
                damping: 0.2
            }
        )
        .is_err());
        assert_eq!(delay.snapshot(), live);
        apply_effect_tone(&state, EffectSettings::Delay(live), sound(0.2)).unwrap();
        assert!(apply_effect_tone(&state, EffectSettings::Delay(live), sound(0.4)).is_err());
        assert_eq!(
            delay.snapshot(),
            DelaySnapshot {
                time_ms: 550.0,
                feedback: 0.2,
                width: 0.5,
                ..live
            }
        );
        let reverb = state.engine.parameters.reverb();
        let chorus = state.engine.parameters.chorus();
        apply_effect_tone(
            &state,
            EffectSettings::Reverb(reverb.snapshot()),
            Tone::Reverb {
                decay_seconds: 4.5,
                damping: 0.12,
            },
        )
        .unwrap();
        apply_effect_tone(
            &state,
            EffectSettings::Chorus(chorus.snapshot()),
            Tone::Chorus {
                rate_hz: 0.3,
                depth_ms: 1.2,
                width: 0.6,
            },
        )
        .unwrap();
        assert_eq!(reverb.decay_seconds(), 4.5);
        assert!(!reverb.enabled());
        assert_eq!(chorus.depth_ms(), 1.2);
        assert!(!chorus.enabled());
    }
}
