use serde::{Deserialize, Serialize};

use crate::state::effects::{ChorusSnapshot, DelaySnapshot, ReverbSnapshot};
use crate::state::parameters::{CompressorDetectorMode, EngineParameters, EqBandType, SoloMode};

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct EngineConfiguration {
    pub sample_rate: u32,
    pub block_size: usize,
    pub channel_count: usize,
    pub bus_count: usize,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct ChannelSnapshot {
    pub input_gain_db: f32,
    pub gain_db: f32,
    pub muted: bool,
    pub solo: bool,
    pub pan: f32,
    pub polarity_inverted: bool,
    pub compressor_enabled: bool,
    pub compressor_threshold_db: f32,
    pub compressor_ratio: f32,
    pub compressor_attack_ms: f32,
    pub compressor_release_ms: f32,
    pub compressor_makeup_db: f32,
    pub compressor_detector_mode: CompressorDetectorMode,
    pub compressor_knee_db: f32,
    pub compressor_sidechain_hpf_hz: f32,
    pub expander_enabled: bool,
    pub expander_threshold_db: f32,
    pub expander_ratio: f32,
    pub expander_attack_ms: f32,
    pub expander_hold_ms: f32,
    pub expander_release_ms: f32,
    pub expander_range_db: f32,
    pub expander_detector_mode: CompressorDetectorMode,
    pub expander_sidechain_hpf_hz: f32,
    pub eq_bands: Vec<EqBandSnapshot>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct EqBandSnapshot {
    pub enabled: bool,
    pub band_type: EqBandType,
    pub frequency_hz: f32,
    pub gain_db: f32,
    pub q: f32,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
pub struct BusSnapshot {
    pub gain_db: f32,
    pub muted: bool,
    pub solo: bool,
    #[serde(default)]
    pub pan: f32,
    pub polarity_inverted: bool,
    pub compressor_enabled: bool,
    pub compressor_threshold_db: f32,
    pub compressor_ratio: f32,
    pub compressor_attack_ms: f32,
    pub compressor_release_ms: f32,
    pub compressor_makeup_db: f32,
    pub compressor_detector_mode: CompressorDetectorMode,
    pub compressor_knee_db: f32,
    pub compressor_sidechain_hpf_hz: f32,
    pub expander_enabled: bool,
    pub expander_threshold_db: f32,
    pub expander_ratio: f32,
    pub expander_attack_ms: f32,
    pub expander_hold_ms: f32,
    pub expander_release_ms: f32,
    pub expander_range_db: f32,
    pub expander_detector_mode: CompressorDetectorMode,
    pub expander_sidechain_hpf_hz: f32,
    pub eq_bands: Vec<EqBandSnapshot>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct EngineStateSnapshot {
    pub configuration: EngineConfiguration,
    pub channels: Vec<ChannelSnapshot>,
    pub buses: Vec<BusSnapshot>,
    pub master_gain_db: f32,
    #[serde(default)]
    pub master_muted: bool,
    #[serde(default = "default_master_limiter_threshold_db")]
    pub master_limiter_threshold_db: f32,
    #[serde(default)]
    pub solo_mode: SoloMode,
    #[serde(default)]
    pub monitor_gain_db: f32,
    #[serde(default)]
    pub monitor_muted: bool,
    #[serde(default)]
    pub reverb: ReverbSnapshot,
    #[serde(default)]
    pub delay: DelaySnapshot,
    #[serde(default)]
    pub chorus: ChorusSnapshot,
}

impl EngineStateSnapshot {
    pub fn from_params(configuration: EngineConfiguration, parameters: &EngineParameters) -> Self {
        let channels = parameters
            .channels()
            .iter()
            .map(|channel| ChannelSnapshot {
                input_gain_db: linear_to_db(channel.input_gain_linear()),
                gain_db: linear_to_db(channel.gain_linear()),
                muted: channel.muted(),
                solo: channel.solo(),
                pan: channel.pan(),
                polarity_inverted: channel.polarity_inverted(),
                compressor_enabled: channel.compressor().enabled(),
                compressor_threshold_db: channel.compressor().threshold_db(),
                compressor_ratio: channel.compressor().ratio(),
                compressor_attack_ms: channel.compressor().attack_ms(),
                compressor_release_ms: channel.compressor().release_ms(),
                compressor_makeup_db: channel.compressor().makeup_db(),
                compressor_detector_mode: channel.compressor().detector_mode(),
                compressor_knee_db: channel.compressor().knee_db(),
                compressor_sidechain_hpf_hz: channel.compressor().sidechain_hpf_hz(),
                expander_enabled: channel.expander().enabled(),
                expander_threshold_db: channel.expander().threshold_db(),
                expander_ratio: channel.expander().ratio(),
                expander_attack_ms: channel.expander().attack_ms(),
                expander_hold_ms: channel.expander().hold_ms(),
                expander_release_ms: channel.expander().release_ms(),
                expander_range_db: channel.expander().range_db(),
                expander_detector_mode: channel.expander().detector_mode(),
                expander_sidechain_hpf_hz: channel.expander().sidechain_hpf_hz(),
                eq_bands: channel
                    .eq_bands()
                    .iter()
                    .map(|band| EqBandSnapshot {
                        enabled: band.enabled(),
                        band_type: band.band_type(),
                        frequency_hz: band.frequency_hz(),
                        gain_db: band.gain_db(),
                        q: band.q(),
                    })
                    .collect(),
            })
            .collect();

        let buses = parameters
            .buses()
            .iter()
            .map(|bus| BusSnapshot {
                gain_db: linear_to_db(bus.gain_linear()),
                muted: bus.muted(),
                solo: bus.solo(),
                pan: bus.pan(),
                polarity_inverted: bus.polarity_inverted(),
                compressor_enabled: bus.compressor().enabled(),
                compressor_threshold_db: bus.compressor().threshold_db(),
                compressor_ratio: bus.compressor().ratio(),
                compressor_attack_ms: bus.compressor().attack_ms(),
                compressor_release_ms: bus.compressor().release_ms(),
                compressor_makeup_db: bus.compressor().makeup_db(),
                compressor_detector_mode: bus.compressor().detector_mode(),
                compressor_knee_db: bus.compressor().knee_db(),
                compressor_sidechain_hpf_hz: bus.compressor().sidechain_hpf_hz(),
                expander_enabled: bus.expander().enabled(),
                expander_threshold_db: bus.expander().threshold_db(),
                expander_ratio: bus.expander().ratio(),
                expander_attack_ms: bus.expander().attack_ms(),
                expander_hold_ms: bus.expander().hold_ms(),
                expander_release_ms: bus.expander().release_ms(),
                expander_range_db: bus.expander().range_db(),
                expander_detector_mode: bus.expander().detector_mode(),
                expander_sidechain_hpf_hz: bus.expander().sidechain_hpf_hz(),
                eq_bands: bus
                    .eq_bands()
                    .iter()
                    .map(|band| EqBandSnapshot {
                        enabled: band.enabled(),
                        band_type: band.band_type(),
                        frequency_hz: band.frequency_hz(),
                        gain_db: band.gain_db(),
                        q: band.q(),
                    })
                    .collect(),
            })
            .collect();

        Self {
            configuration,
            channels,
            buses,
            master_gain_db: linear_to_db(parameters.master().gain_linear()),
            master_muted: parameters.master().muted(),
            master_limiter_threshold_db: parameters.master().limiter_threshold_db(),
            solo_mode: parameters.monitor().solo_mode(),
            monitor_gain_db: linear_to_db(parameters.monitor().gain_linear()),
            monitor_muted: parameters.monitor().muted(),
            reverb: parameters.reverb().snapshot(),
            delay: parameters.delay().snapshot(),
            chorus: parameters.chorus().snapshot(),
        }
    }
}

fn default_master_limiter_threshold_db() -> f32 {
    -1.0
}

fn linear_to_db(value: f32) -> f32 {
    let clamped = value.max(0.000_01);
    20.0 * clamped.log10()
}
