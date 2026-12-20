// A selective recall can only reach these processors. Never run a profile
// recall to paste settings: profiles also contain gains, mutes and routing.
use super::routing::StripTarget;
use crate::app_state::AppState;
use mxyzptlk_audio_engine::state::{CompressorDetectorMode, CompressorParameters};
use mxyzptlk_audio_engine::{
    ChannelParameters, EngineParameters, EqBandParameters, EqBandSnapshot, ExpanderParameters,
};
use serde::Deserialize;

#[derive(Clone, Debug, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
struct Gate {
    enabled: bool,
    detector_mode: CompressorDetectorMode,
    threshold_db: f32,
    ratio: f32,
    attack_ms: f32,
    hold_ms: f32,
    release_ms: f32,
    range_db: f32,
    sidechain_hpf_hz: f32,
}

#[derive(Clone, Debug, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
struct Dynamics {
    enabled: bool,
    detector_mode: CompressorDetectorMode,
    threshold_db: f32,
    ratio: f32,
    attack_ms: f32,
    release_ms: f32,
    makeup_db: f32,
    knee_db: f32,
    sidechain_hpf_hz: f32,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Processing {
    gate: Option<Gate>,
    dynamics: Option<Dynamics>,
    eq: Option<[EqBandSnapshot; 6]>,
}

struct Strip<'a> {
    gate: &'a ExpanderParameters,
    dynamics: &'a CompressorParameters,
    eq: &'a [EqBandParameters],
}

impl<'a> From<&'a ChannelParameters> for Strip<'a> {
    fn from(channel: &'a ChannelParameters) -> Self {
        Self {
            gate: channel.expander(),
            dynamics: channel.compressor(),
            eq: channel.eq_bands(),
        }
    }
}

impl Strip<'_> {
    fn read(&self, scope: &Processing) -> Processing {
        let gate = self.gate;
        let comp = self.dynamics;
        Processing {
            gate: scope.gate.as_ref().map(|_| Gate {
                enabled: gate.enabled(),
                detector_mode: gate.detector_mode(),
                threshold_db: gate.threshold_db(),
                ratio: gate.ratio(),
                attack_ms: gate.attack_ms(),
                hold_ms: gate.hold_ms(),
                release_ms: gate.release_ms(),
                range_db: gate.range_db(),
                sidechain_hpf_hz: gate.sidechain_hpf_hz(),
            }),
            dynamics: scope.dynamics.as_ref().map(|_| Dynamics {
                enabled: comp.enabled(),
                detector_mode: comp.detector_mode(),
                threshold_db: comp.threshold_db(),
                ratio: comp.ratio(),
                attack_ms: comp.attack_ms(),
                release_ms: comp.release_ms(),
                makeup_db: comp.makeup_db(),
                knee_db: comp.knee_db(),
                sidechain_hpf_hz: comp.sidechain_hpf_hz(),
            }),
            eq: scope.eq.as_ref().map(|_| {
                std::array::from_fn(|i| {
                    let band = &self.eq[i];
                    EqBandSnapshot {
                        enabled: band.enabled(),
                        band_type: band.band_type(),
                        frequency_hz: band.frequency_hz(),
                        gain_db: band.gain_db(),
                        q: band.q(),
                    }
                })
            }),
        }
    }

    fn apply(&self, change: &Processing) {
        if let Some(g) = &change.gate {
            self.gate.set_enabled(g.enabled);
            self.gate.set_detector_mode(g.detector_mode);
            self.gate.set_threshold_db(g.threshold_db);
            self.gate.set_ratio(g.ratio);
            self.gate.set_attack_ms(g.attack_ms);
            self.gate.set_hold_ms(g.hold_ms);
            self.gate.set_release_ms(g.release_ms);
            self.gate.set_range_db(g.range_db);
            self.gate.set_sidechain_hpf_hz(g.sidechain_hpf_hz);
        }
        if let Some(c) = &change.dynamics {
            self.dynamics.set_enabled(c.enabled);
            self.dynamics.set_detector_mode(c.detector_mode);
            self.dynamics.set_threshold_db(c.threshold_db);
            self.dynamics.set_ratio(c.ratio);
            self.dynamics.set_attack_ms(c.attack_ms);
            self.dynamics.set_release_ms(c.release_ms);
            self.dynamics.set_makeup_db(c.makeup_db);
            self.dynamics.set_knee_db(c.knee_db);
            self.dynamics.set_sidechain_hpf_hz(c.sidechain_hpf_hz);
        }
        if let Some(bands) = &change.eq {
            for (param, band) in self.eq.iter().zip(bands) {
                param.set_enabled(band.enabled);
                param.set_band_type(band.band_type);
                param.set_frequency_hz(band.frequency_hz);
                param.set_gain_db(band.gain_db);
                param.set_q(band.q);
            }
        }
    }
}

pub fn apply_processing(
    state: &AppState,
    target: StripTarget,
    expected: Processing,
    change: Processing,
) -> Result<(), String> {
    let _profile = state
        .profile_lock
        .lock()
        .map_err(|_| "Mixer unavailable.")?;
    commit(&state.engine.parameters, target, &expected, &change)
}

fn commit(
    parameters: &EngineParameters,
    target: StripTarget,
    expected: &Processing,
    change: &Processing,
) -> Result<(), String> {
    let strip = match target {
        StripTarget::Channel { index } => parameters.channel(index).map(Strip::from),
        StripTarget::Bus { index } => parameters.bus(index).map(|b| Strip {
            gate: b.expander(),
            dynamics: b.compressor(),
            eq: b.eq_bands(),
        }),
    }
    .ok_or("This channel or bus is unavailable.")?;

    if strip.eq.len() != 6 || change == &Processing::default() {
        return Err("Select at least one supported processor.".into());
    }
    // Exercise exactly the engine's own clamps on a detached strip. A malformed
    // request must not result in a partial recall or a silently clamped sound.
    let scratch = ChannelParameters::new();
    let checked = Strip::from(&scratch);
    checked.apply(change);
    if &checked.read(change) != change {
        return Err("Preset contains out-of-range processing values.".into());
    }
    let mut update = parameters.prepare_update().map_err(str::to_string)?;
    if &strip.read(change) != expected {
        return Err("Processing changed after preview. Review the strip again.".into());
    }
    update.begin();
    strip.apply(change);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use mxyzptlk_audio_engine::EqBandType;

    fn scope() -> Processing {
        Processing {
            eq: Some(std::array::from_fn(|_| EqBandSnapshot {
                enabled: true,
                band_type: EqBandType::Peak,
                frequency_hz: 500.0,
                gain_db: -2.0,
                q: 1.2,
            })),
            gate: Some(Gate {
                enabled: true,
                detector_mode: CompressorDetectorMode::Peak,
                threshold_db: -52.0,
                ratio: 1.4,
                attack_ms: 5.0,
                hold_ms: 30.0,
                release_ms: 150.0,
                range_db: 15.0,
                sidechain_hpf_hz: 120.0,
            }),
            dynamics: None,
        }
    }

    #[test]
    fn partial_recall_is_scoped_even_for_soloed_muted_strips() {
        let params = EngineParameters::new(2, 1);
        let channel = params.channel(1).unwrap();
        channel.set_gain_linear(0.65);
        channel.set_pan(0.38);
        channel.set_muted(true);
        channel.set_solo(true);
        channel.compressor().set_threshold_db(-37.0);
        let change = scope();
        let before = Strip::from(channel).read(&change);
        commit(&params, StripTarget::Channel { index: 1 }, &before, &change).unwrap();
        assert_eq!(Strip::from(channel).read(&change), change);
        assert_eq!(channel.compressor().threshold_db(), -37.0);
        assert!(channel.muted() && channel.solo());
        assert_eq!(channel.gain_linear(), 0.65);
        assert_eq!(channel.pan(), 0.38);
        assert_eq!(
            Strip::from(params.channel(0).unwrap()).read(&change),
            before
        );
        assert!(!params.bus(0).unwrap().expander().enabled());
    }

    #[test]
    fn bus_can_recall_a_compressor_without_touching_channel_or_gain() {
        let params = EngineParameters::new(1, 1);
        let channel = params.channel(0).unwrap();
        let change: Processing = serde_json::from_value(serde_json::json!({"dynamics": {
            "enabled": true, "detector_mode": "Rms", "threshold_db": -24, "ratio": 3.5,
            "attack_ms": 7.5, "release_ms": 110, "makeup_db": 1, "knee_db": 5,
            "sidechain_hpf_hz": 90
        }}))
        .unwrap();
        let before = Strip::from(channel).read(&change);
        let bus = params.bus(0).unwrap();
        bus.set_gain_linear(0.42);
        commit(&params, StripTarget::Bus { index: 0 }, &before, &change).unwrap();
        assert!(bus.compressor().enabled());
        assert_eq!(bus.compressor().threshold_db(), -24.0);
        assert_eq!(
            bus.compressor().detector_mode(),
            CompressorDetectorMode::Rms
        );
        assert_eq!(bus.gain_linear(), 0.42);
        assert!(!channel.compressor().enabled());
        assert!(commit(&params, StripTarget::Bus { index: 0 }, &before, &change).is_err());
    }

    #[test]
    fn stale_wrong_scope_and_malformed_requests_are_atomic_noops() {
        let params = EngineParameters::new(1, 1);
        let current = Strip::from(params.channel(0).unwrap());
        let change = scope();
        let before = current.read(&change);
        let apply = |expected: &Processing, next: &Processing| {
            commit(&params, StripTarget::Channel { index: 0 }, expected, next)
        };
        assert!(apply(&change, &change).is_err());
        let mut malformed = change.clone();
        malformed.eq.as_mut().unwrap()[5].q = f32::NAN;
        assert!(apply(&before, &malformed).is_err());
        malformed.eq.as_mut().unwrap()[5].q = 999.0;
        assert!(apply(&before, &malformed).is_err());
        malformed.eq = None;
        assert!(apply(&before, &malformed).is_err());
        assert!(commit(&params, StripTarget::Bus { index: 1 }, &before, &change).is_err());
        assert!(serde_json::from_str::<Processing>(r#"{"eq":[]}"#).is_err());
        assert!(serde_json::from_str::<Processing>(r#"{"muted":false}"#).is_err());
        assert_eq!(current.read(&change), before);
    }
}
