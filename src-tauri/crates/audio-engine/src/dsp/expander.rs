use std::f32::consts::PI;

use crate::dsp::smoothing::{crossfade, Smoother};
use crate::state::{CompressorDetectorMode, ExpanderParameters};

pub struct ExpanderBank {
    channels: Vec<Expander>,
}

impl ExpanderBank {
    pub fn new(channel_count: usize, sample_rate: u32) -> Self {
        let count = channel_count.max(1);
        Self {
            channels: (0..count).map(|_| Expander::new(sample_rate)).collect(),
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
        params: &ExpanderParameters,
    ) -> f32 {
        let Some(channel) = self.channels.get_mut(channel_index) else {
            return 0.0;
        };
        channel.process_buffer(buffer, params)
    }
}

struct Expander {
    sample_rate: f32,
    wet: Smoother,
    envelope: f32,
    attack_coeff: f32,
    release_coeff: f32,
    last_attack_bits: u32,
    last_release_bits: u32,
    last_detector_bits: u32,
    last_hold_bits: u32,
    hold_samples: usize,
    hold_remaining: usize,
    last_sidechain_bits: u32,
    sidechain: SidechainHpf,
}

impl Expander {
    fn new(sample_rate: u32) -> Self {
        Self {
            sample_rate: sample_rate.max(1) as f32,
            wet: Smoother::new(0.0, sample_rate, BYPASS_SMOOTH_MS),
            envelope: 0.0,
            attack_coeff: 0.0,
            release_coeff: 0.0,
            last_attack_bits: 0,
            last_release_bits: 0,
            last_detector_bits: CompressorDetectorMode::Peak as u32,
            last_hold_bits: 0,
            hold_samples: 0,
            hold_remaining: 0,
            last_sidechain_bits: 0,
            sidechain: SidechainHpf::new(),
        }
    }

    fn reset(&mut self) {
        self.envelope = 0.0;
        self.hold_remaining = 0;
        self.sidechain.reset();
    }

    fn process_buffer(&mut self, buffer: &mut [f32], params: &ExpanderParameters) -> f32 {
        let enabled = params.enabled();
        self.wet.set_target(if enabled { 1.0 } else { 0.0 });
        if !enabled && self.wet.is_settled() {
            self.reset();
            return 0.0;
        }

        // Retain detector and hold state during the fade, including a quick
        // re-enable before the bypass has settled.

        let attack_ms = params.attack_ms().max(0.1);
        let release_ms = params.release_ms().max(0.1);
        let attack_bits = attack_ms.to_bits();
        let release_bits = release_ms.to_bits();
        let detector_mode = params.detector_mode();
        let detector_bits = detector_mode as u32;
        let hold_ms = params.hold_ms().max(0.0);
        let hold_bits = hold_ms.to_bits();
        let sidechain_hpf_hz = params.sidechain_hpf_hz().max(0.0);
        let sidechain_bits = sidechain_hpf_hz.to_bits();

        if self.last_attack_bits != attack_bits || self.last_release_bits != release_bits {
            self.last_attack_bits = attack_bits;
            self.last_release_bits = release_bits;
            self.attack_coeff = coefficient_from_ms(attack_ms, self.sample_rate);
            self.release_coeff = coefficient_from_ms(release_ms, self.sample_rate);
        }

        if self.last_detector_bits != detector_bits {
            self.last_detector_bits = detector_bits;
            self.reset();
        }

        if self.last_hold_bits != hold_bits {
            self.last_hold_bits = hold_bits;
            self.hold_samples = ((hold_ms / 1000.0) * self.sample_rate).round() as usize;
            self.hold_remaining = self.hold_remaining.min(self.hold_samples);
        }

        if self.last_sidechain_bits != sidechain_bits {
            self.last_sidechain_bits = sidechain_bits;
            self.sidechain
                .set_cutoff(sidechain_hpf_hz, self.sample_rate);
        }

        let threshold_db = params.threshold_db();
        let ratio = params.ratio().max(1.0);
        let range_db = params.range_db().max(0.0);

        let mut min_gain_db = 0.0_f32;

        for sample in buffer.iter_mut() {
            let input = *sample;
            let detector_input = self.sidechain.process(input);
            let envelope_db = match detector_mode {
                CompressorDetectorMode::Peak => {
                    let level = detector_input.abs().max(1.0e-9);
                    if level > self.envelope {
                        self.envelope =
                            self.attack_coeff * self.envelope + (1.0 - self.attack_coeff) * level;
                    } else {
                        self.envelope =
                            self.release_coeff * self.envelope + (1.0 - self.release_coeff) * level;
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
                            self.release_coeff * self.envelope + (1.0 - self.release_coeff) * power;
                    }
                    10.0 * self.envelope.log10()
                }
            };

            let mut gain_db = if envelope_db >= threshold_db {
                self.hold_remaining = self.hold_samples;
                0.0
            } else if self.hold_remaining > 0 {
                self.hold_remaining = self.hold_remaining.saturating_sub(1);
                0.0
            } else {
                (threshold_db + (envelope_db - threshold_db) * ratio) - envelope_db
            };

            if range_db > 0.0 {
                gain_db = gain_db.max(-range_db);
            }

            if gain_db < min_gain_db {
                min_gain_db = gain_db;
            }

            let gain = db_to_gain(gain_db);
            *sample = crossfade(input, input * gain, self.wet.next_value());
        }

        min_gain_db
    }
}

const BYPASS_SMOOTH_MS: f32 = 5.0;

fn coefficient_from_ms(ms: f32, sample_rate: f32) -> f32 {
    let time_s = (ms / 1000.0).max(1.0e-4);
    (-1.0 / (time_s * sample_rate.max(1.0))).exp()
}

fn db_to_gain(db: f32) -> f32 {
    10.0_f32.powf(db / 20.0)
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

#[cfg(test)]
mod tests {
    use super::*;

    const INPUT: f32 = 0.02;

    fn params() -> ExpanderParameters {
        let params = ExpanderParameters::new();
        params.set_enabled(true);
        params.set_sidechain_hpf_hz(0.0);
        params.set_attack_ms(0.1);
        params.set_threshold_db(-20.0);
        params.set_ratio(4.0);
        params.set_range_db(40.0);
        params
    }

    fn assert_continuous(samples: &[f32], mut previous: f32) {
        for &sample in samples {
            assert!(sample.is_finite());
            assert!((sample - previous).abs() < 0.000_09);
            previous = sample;
        }
    }

    #[test]
    fn gate_bypass_ramps_and_returns_exact_dry_audio() {
        let params = params();
        let mut gate = Expander::new(48_000);
        let mut warm = [INPUT; 2_048];
        gate.process_buffer(&mut warm, &params);
        let gated = warm[warm.len() - 1];
        assert!((gated - INPUT * 0.01).abs() < 0.000_001);

        params.set_enabled(false);
        let mut dry = [INPUT; 512];
        gate.process_buffer(&mut dry, &params);
        assert_continuous(&dry, gated);
        assert!(dry[240..]
            .iter()
            .all(|sample| sample.to_bits() == INPUT.to_bits()));
        let original = [0.0_f32, -0.0, -0.123, 0.245, f32::MIN_POSITIVE];
        let mut bypassed = original;
        assert_eq!(gate.process_buffer(&mut bypassed, &params), 0.0);
        for (actual, expected) in bypassed.iter().zip(original) {
            assert_eq!(actual.to_bits(), expected.to_bits());
        }

        params.set_enabled(true);
        let mut restored = [INPUT; 512];
        gate.process_buffer(&mut restored, &params);
        assert_continuous(&restored, INPUT);
        assert!((restored[restored.len() - 1] - gated).abs() < 0.000_001);
    }

    #[test]
    fn rapid_gate_bypass_changes_keep_detector_and_hold_state() {
        let params = params();
        let mut gate = Expander::new(48_000);
        let mut warm = [INPUT; 2_048];
        gate.process_buffer(&mut warm, &params);
        let mut previous = warm[warm.len() - 1];
        for toggle in 0..100 {
            params.set_enabled(toggle % 2 != 0);
            let mut block = [INPUT; 32];
            gate.process_buffer(&mut block, &params);
            assert_continuous(&block, previous);
            previous = block[block.len() - 1];
            assert!((gate.envelope - INPUT).abs() < 0.000_01);
        }

        params.set_enabled(true);
        let mut loud = [0.5; 512];
        gate.process_buffer(&mut loud, &params);
        assert!(gate.hold_remaining > 0);
        params.set_enabled(false);
        gate.process_buffer(&mut [0.0; 32], &params);
        assert!(gate.hold_remaining > 0);
        params.set_enabled(true);
        gate.process_buffer(&mut [0.0; 32], &params);
        assert!(gate.hold_remaining > 0);
    }
}
