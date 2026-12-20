use std::f32::consts::PI;

use crate::dsp::smoothing::{crossfade, Smoother};
use crate::state::{CompressorDetectorMode, CompressorParameters};

pub struct CompressorBank {
    channels: Vec<Compressor>,
}

impl CompressorBank {
    pub fn new(channel_count: usize, sample_rate: u32) -> Self {
        let count = channel_count.max(1);
        Self {
            channels: (0..count).map(|_| Compressor::new(sample_rate)).collect(),
        }
    }

    pub fn reset(&mut self) {
        for channel in self.channels.iter_mut() {
            channel.reset();
        }
    }

    pub fn process_channel(
        &mut self,
        channel_index: usize,
        buffer: &mut [f32],
        params: &CompressorParameters,
    ) -> f32 {
        let Some(channel) = self.channels.get_mut(channel_index) else {
            return 0.0;
        };
        channel.process_buffer(buffer, params)
    }
}

struct Compressor {
    sample_rate: f32,
    wet: Smoother,
    envelope: f32,
    attack_coeff: f32,
    fast_release_coeff: f32,
    slow_release_coeff: f32,
    last_attack_bits: u32,
    last_release_bits: u32,
    last_detector_bits: u32,
    last_sidechain_bits: u32,
    last_gain_db: f32,
    sidechain: SidechainHpf,
}

impl Compressor {
    fn new(sample_rate: u32) -> Self {
        Self {
            sample_rate: sample_rate.max(1) as f32,
            wet: Smoother::new(0.0, sample_rate, BYPASS_SMOOTH_MS),
            envelope: 0.0,
            attack_coeff: 0.0,
            fast_release_coeff: 0.0,
            slow_release_coeff: 0.0,
            last_attack_bits: 0,
            last_release_bits: 0,
            last_detector_bits: CompressorDetectorMode::Peak as u32,
            last_sidechain_bits: 0,
            last_gain_db: 0.0,
            sidechain: SidechainHpf::new(),
        }
    }

    fn reset(&mut self) {
        self.envelope = 0.0;
        self.last_gain_db = 0.0;
        self.sidechain.reset();
    }

    fn process_buffer(&mut self, buffer: &mut [f32], params: &CompressorParameters) -> f32 {
        let enabled = params.enabled();
        self.wet.set_target(if enabled { 1.0 } else { 0.0 });
        if !enabled && self.wet.is_settled() {
            self.reset();
            return 0.0;
        }

        // Keep the detector running until the dry crossfade finishes. A quick
        // re-enable then continues from the current envelope instead of resetting it.

        let attack_ms = params.attack_ms().max(0.1);
        let release_ms = params.release_ms().max(0.1);
        let attack_bits = attack_ms.to_bits();
        let release_bits = release_ms.to_bits();
        let detector_mode = params.detector_mode();
        let detector_bits = detector_mode as u32;
        let sidechain_hpf_hz = params.sidechain_hpf_hz().max(0.0);
        let sidechain_bits = sidechain_hpf_hz.to_bits();

        if self.last_attack_bits != attack_bits || self.last_release_bits != release_bits {
            self.last_attack_bits = attack_bits;
            self.last_release_bits = release_bits;
            self.attack_coeff = coefficient_from_ms(attack_ms, self.sample_rate);
            let fast_ms = (release_ms * AUTO_RELEASE_FAST_RATIO).max(0.1);
            self.fast_release_coeff = coefficient_from_ms(fast_ms, self.sample_rate);
            self.slow_release_coeff = coefficient_from_ms(release_ms, self.sample_rate);
        }

        if self.last_detector_bits != detector_bits {
            self.last_detector_bits = detector_bits;
            self.reset();
        }

        if self.last_sidechain_bits != sidechain_bits {
            self.last_sidechain_bits = sidechain_bits;
            self.sidechain
                .set_cutoff(sidechain_hpf_hz, self.sample_rate);
        }

        let threshold_db = params.threshold_db();
        let ratio = params.ratio().max(1.0);
        let makeup_db = params.makeup_db();
        let knee_db = params.knee_db().max(0.0);
        let makeup_gain = db_to_gain(makeup_db);

        let mut min_gain_db = 0.0_f32;

        for sample in buffer.iter_mut() {
            let input = *sample;
            let detector_input = self.sidechain.process(input);
            let release_weight = (-self.last_gain_db / AUTO_RELEASE_GR_RANGE_DB).clamp(0.0, 1.0);
            let release_coeff = self.fast_release_coeff
                + (self.slow_release_coeff - self.fast_release_coeff) * release_weight;
            let envelope_db = match detector_mode {
                CompressorDetectorMode::Peak => {
                    let level = detector_input.abs().max(1.0e-9);
                    if level > self.envelope {
                        self.envelope =
                            self.attack_coeff * self.envelope + (1.0 - self.attack_coeff) * level;
                    } else {
                        self.envelope =
                            release_coeff * self.envelope + (1.0 - release_coeff) * level;
                    }
                    20.0 * self.envelope.log10()
                }
                CompressorDetectorMode::Rms => {
                    let power = (detector_input * detector_input).max(1.0e-12);
                    if power > self.envelope {
                        self.envelope =
                            self.attack_coeff * self.envelope + (1.0 - self.attack_coeff) * power;
                    } else {
                        self.envelope =
                            release_coeff * self.envelope + (1.0 - release_coeff) * power;
                    }
                    10.0 * self.envelope.log10()
                }
            };

            let gain_db = compute_gain_db(envelope_db, threshold_db, ratio, knee_db);
            self.last_gain_db = gain_db;
            if gain_db < min_gain_db {
                min_gain_db = gain_db;
            }

            let gain = db_to_gain(gain_db) * makeup_gain;
            *sample = crossfade(input, input * gain, self.wet.next_value());
        }

        min_gain_db
    }
}

fn coefficient_from_ms(ms: f32, sample_rate: f32) -> f32 {
    let time_s = (ms / 1000.0).max(1.0e-4);
    (-1.0 / (time_s * sample_rate.max(1.0))).exp()
}

fn db_to_gain(db: f32) -> f32 {
    10.0_f32.powf(db / 20.0)
}

fn compute_gain_db(level_db: f32, threshold_db: f32, ratio: f32, knee_db: f32) -> f32 {
    if knee_db <= 0.0 {
        if level_db <= threshold_db {
            return 0.0;
        }
        return (threshold_db + (level_db - threshold_db) / ratio) - level_db;
    }

    let half_knee = knee_db * 0.5;
    let lower = threshold_db - half_knee;
    let upper = threshold_db + half_knee;

    if level_db <= lower {
        return 0.0;
    }

    if level_db >= upper {
        return (threshold_db + (level_db - threshold_db) / ratio) - level_db;
    }

    let delta = level_db - lower;
    let y = level_db + (1.0 / ratio - 1.0) * (delta * delta) / (2.0 * knee_db);
    y - level_db
}

struct SidechainHpf {
    cutoff_hz: f32,
    coeff: f32,
    prev_input: f32,
    prev_output: f32,
}

impl SidechainHpf {
    fn new() -> Self {
        Self {
            cutoff_hz: 0.0,
            coeff: 0.0,
            prev_input: 0.0,
            prev_output: 0.0,
        }
    }

    fn reset(&mut self) {
        self.prev_input = 0.0;
        self.prev_output = 0.0;
    }

    fn set_cutoff(&mut self, cutoff_hz: f32, sample_rate: f32) {
        self.cutoff_hz = cutoff_hz;
        if cutoff_hz <= 0.0 {
            self.coeff = 0.0;
            return;
        }
        let omega = 2.0 * PI * cutoff_hz / sample_rate.max(1.0);
        self.coeff = (-omega).exp();
    }

    fn process(&mut self, input: f32) -> f32 {
        if self.cutoff_hz <= 0.0 {
            self.prev_input = input;
            return input;
        }
        let output = self.coeff * (self.prev_output + input - self.prev_input);
        self.prev_input = input;
        self.prev_output = output;
        output
    }
}

const AUTO_RELEASE_FAST_RATIO: f32 = 0.25;
const AUTO_RELEASE_GR_RANGE_DB: f32 = 12.0;
const BYPASS_SMOOTH_MS: f32 = 5.0;

#[cfg(test)]
mod tests {
    use super::*;

    const INPUT: f32 = 0.5;

    fn params() -> CompressorParameters {
        let params = CompressorParameters::new();
        params.set_enabled(true);
        params.set_sidechain_hpf_hz(0.0);
        params.set_attack_ms(0.1);
        params.set_threshold_db(-24.0);
        params.set_ratio(4.0);
        params
    }

    fn assert_continuous(samples: &[f32], mut previous: f32) {
        for &sample in samples {
            assert!(sample.is_finite());
            assert!((sample - previous).abs() < 0.003);
            previous = sample;
        }
    }

    #[test]
    fn bypass_ramps_without_changing_settled_compression() {
        let params = params();
        let mut compressor = Compressor::new(48_000);
        let mut warm = [INPUT; 2_048];
        compressor.process_buffer(&mut warm, &params);
        let compressed = warm[warm.len() - 1];
        let expected = INPUT * db_to_gain(compute_gain_db(20.0 * INPUT.log10(), -24.0, 4.0, 0.0));
        assert!((compressed - expected).abs() < 0.000_01);

        params.set_enabled(false);
        let mut dry = [INPUT; 512];
        compressor.process_buffer(&mut dry, &params);
        assert_continuous(&dry, compressed);
        assert!(dry[240..]
            .iter()
            .all(|sample| sample.to_bits() == INPUT.to_bits()));
        let original = [0.0_f32, -0.0, -0.123, 0.245, f32::MIN_POSITIVE];
        let mut bypassed = original;
        assert_eq!(compressor.process_buffer(&mut bypassed, &params), 0.0);
        for (actual, expected) in bypassed.iter().zip(original) {
            assert_eq!(actual.to_bits(), expected.to_bits());
        }

        params.set_enabled(true);
        let mut restored = [INPUT; 512];
        compressor.process_buffer(&mut restored, &params);
        assert_continuous(&restored, INPUT);
        assert!((restored[restored.len() - 1] - compressed).abs() < 0.000_01);
    }

    #[test]
    fn rapid_bypass_changes_preserve_detector_state() {
        let params = params();
        let mut compressor = Compressor::new(48_000);
        let mut warm = [INPUT; 2_048];
        compressor.process_buffer(&mut warm, &params);
        let mut previous = warm[warm.len() - 1];
        for toggle in 0..100 {
            params.set_enabled(toggle % 2 != 0);
            let mut block = [INPUT; 32];
            compressor.process_buffer(&mut block, &params);
            assert_continuous(&block, previous);
            previous = block[block.len() - 1];
            assert!((compressor.envelope - INPUT).abs() < 0.000_01);
        }
        params.set_enabled(false);
        let mut dry = [INPUT; 512];
        compressor.process_buffer(&mut dry, &params);
        assert_continuous(&dry, previous);
        assert_eq!(dry[dry.len() - 1], INPUT);
    }

    #[test]
    fn makeup_gain_is_also_faded_out_on_bypass() {
        let params = params();
        params.set_ratio(1.0);
        params.set_makeup_db(6.0);
        let mut compressor = Compressor::new(48_000);
        let mut warm = [0.2; 512];
        compressor.process_buffer(&mut warm, &params);
        let boosted = warm[warm.len() - 1];
        assert!((boosted - 0.2 * db_to_gain(6.0)).abs() < 0.000_01);
        params.set_enabled(false);
        let mut dry = [0.2; 512];
        compressor.process_buffer(&mut dry, &params);
        assert_continuous(&dry, boosted);
        assert_eq!(dry[dry.len() - 1], 0.2);
    }
}
