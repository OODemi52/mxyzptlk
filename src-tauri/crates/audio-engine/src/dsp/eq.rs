use std::f32::consts::PI;

use crate::dsp::biquad::{Biquad, BiquadCoefficients};
use crate::dsp::smoothing::{crossfade, Smoother};
use crate::state::{EqBandParameters, EqBandType};

pub struct EqBank {
    channels: Vec<TrackEq>,
    sample_rate: f32,
}

struct TrackEq {
    bands: Vec<EqBandState>,
}

struct EqBandState {
    filter: Biquad,
    previous_filter: Biquad,
    type_fade: Smoother,
    wet: Smoother,
    last_enabled: bool,
    last_type: EqBandType,
    last_freq_bits: u32,
    last_gain_bits: u32,
    last_q_bits: u32,
    smoothed_freq_hz: f32,
    smoothed_gain_db: f32,
    smoothed_q: f32,
    last_coeff_type: EqBandType,
    last_coeff_freq_bits: u32,
    last_coeff_gain_bits: u32,
    last_coeff_q_bits: u32,
}

impl EqBank {
    pub fn new(channel_count: usize, band_count: usize, sample_rate: u32) -> Self {
        let channel_count = channel_count.max(1);
        let band_count = band_count.max(1);
        Self {
            channels: (0..channel_count)
                .map(|_| TrackEq::new(band_count, sample_rate))
                .collect(),
            sample_rate: sample_rate.max(1) as f32,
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
        band_params: &[EqBandParameters],
    ) {
        let Some(channel) = self.channels.get_mut(channel_index) else {
            return;
        };

        for (band, params) in channel.bands.iter_mut().zip(band_params.iter()) {
            band.process(buffer, params, self.sample_rate);
        }
    }
}

impl TrackEq {
    fn new(band_count: usize, sample_rate: u32) -> Self {
        Self {
            bands: (0..band_count)
                .map(|_| EqBandState::new(sample_rate))
                .collect(),
        }
    }

    fn reset(&mut self) {
        for band in self.bands.iter_mut() {
            band.reset();
        }
    }
}

impl EqBandState {
    fn new(sample_rate: u32) -> Self {
        Self {
            filter: Biquad::new(),
            previous_filter: Biquad::new(),
            type_fade: Smoother::new(1.0, sample_rate, BYPASS_SMOOTH_MS),
            wet: Smoother::new(0.0, sample_rate, BYPASS_SMOOTH_MS),
            last_enabled: false,
            last_type: EqBandType::Peak,
            last_freq_bits: 0,
            last_gain_bits: 0,
            last_q_bits: 0,
            smoothed_freq_hz: 0.0,
            smoothed_gain_db: 0.0,
            smoothed_q: 1.0,
            last_coeff_type: EqBandType::Peak,
            last_coeff_freq_bits: 0,
            last_coeff_gain_bits: 0,
            last_coeff_q_bits: 0,
        }
    }

    fn reset(&mut self) {
        self.filter.reset();
        self.previous_filter.reset();
        self.last_enabled = false;
    }

    fn process(&mut self, buffer: &mut [f32], params: &EqBandParameters, sample_rate: f32) {
        let enabled = params.enabled();
        self.wet.set_target(if enabled { 1.0 } else { 0.0 });
        if !enabled && self.wet.is_settled() {
            if self.last_enabled {
                self.reset();
            }
            return;
        }

        let requested_type = params.band_type();
        let target_freq_hz = clamp_freq(params.frequency_hz(), sample_rate);
        let target_gain_db = params.gain_db();
        let target_q = params.q().max(MIN_Q);

        let freq_bits = target_freq_hz.to_bits();
        let gain_bits = target_gain_db.to_bits();
        let q_bits = target_q.to_bits();

        // Complete the current type crossfade before accepting another type.
        // Fast UI changes then coalesce to the latest request, without throwing
        // away either audible filter state or allocating more processing paths.
        let changing_type =
            self.last_enabled && self.last_type != requested_type && self.type_fade.is_settled();
        if changing_type {
            self.previous_filter = std::mem::take(&mut self.filter);
            self.type_fade = Smoother::new(0.0, sample_rate as u32, BYPASS_SMOOTH_MS);
            self.type_fade.set_target(1.0);
        } else if !self.last_enabled {
            self.type_fade = Smoother::new(1.0, sample_rate as u32, BYPASS_SMOOTH_MS);
        }

        if !self.last_enabled || changing_type {
            self.last_enabled = true;
            self.last_type = requested_type;
            self.last_freq_bits = freq_bits;
            self.last_gain_bits = gain_bits;
            self.last_q_bits = q_bits;
            self.smoothed_freq_hz = target_freq_hz;
            self.smoothed_gain_db = target_gain_db;
            self.smoothed_q = target_q;
            self.filter.reset();
        } else if self.last_freq_bits != freq_bits
            || self.last_gain_bits != gain_bits
            || self.last_q_bits != q_bits
        {
            self.last_freq_bits = freq_bits;
            self.last_gain_bits = gain_bits;
            self.last_q_bits = q_bits;
        }

        let band_type = self.last_type;
        let smoothing = smoothing_factor(buffer.len(), sample_rate);
        self.smoothed_freq_hz = smooth_value(self.smoothed_freq_hz, target_freq_hz, smoothing);
        self.smoothed_gain_db = smooth_value(self.smoothed_gain_db, target_gain_db, smoothing);
        self.smoothed_q = smooth_value(self.smoothed_q, target_q, smoothing);

        let coeff_freq_bits = self.smoothed_freq_hz.to_bits();
        let coeff_gain_bits = self.smoothed_gain_db.to_bits();
        let coeff_q_bits = self.smoothed_q.to_bits();

        if self.last_coeff_type != band_type
            || self.last_coeff_freq_bits != coeff_freq_bits
            || self.last_coeff_gain_bits != coeff_gain_bits
            || self.last_coeff_q_bits != coeff_q_bits
        {
            let coefficients = compute_coefficients(
                band_type,
                self.smoothed_freq_hz,
                self.smoothed_gain_db,
                self.smoothed_q,
                sample_rate,
            );
            self.filter.set_coefficients(coefficients);
            self.last_coeff_type = band_type;
            self.last_coeff_freq_bits = coeff_freq_bits;
            self.last_coeff_gain_bits = coeff_gain_bits;
            self.last_coeff_q_bits = coeff_q_bits;
        }

        for sample in buffer.iter_mut() {
            let input = *sample;
            let mut filtered = self.filter.process_sample(input);
            if !self.type_fade.is_settled() {
                let previous = self.previous_filter.process_sample(input);
                filtered = crossfade(previous, filtered, self.type_fade.next_value());
            }
            *sample = crossfade(input, filtered, self.wet.next_value());
        }
    }
}

const MIN_FREQ_HZ: f32 = 20.0;
const MAX_FREQ_HZ: f32 = 22_000.0;
const MIN_Q: f32 = 0.000_1;
const SHELF_SLOPE: f32 = 1.0;
const SMOOTH_TIME_MS: f32 = 20.0;
const BYPASS_SMOOTH_MS: f32 = 5.0;

fn clamp_freq(freq_hz: f32, sample_rate: f32) -> f32 {
    let nyquist = (sample_rate * 0.5) - 1.0;
    let max_allowed = MAX_FREQ_HZ.min(nyquist.max(MIN_FREQ_HZ));
    freq_hz.clamp(MIN_FREQ_HZ, max_allowed)
}

fn smoothing_factor(block_size: usize, sample_rate: f32) -> f32 {
    if block_size == 0 {
        return 0.0;
    }
    let tau = (SMOOTH_TIME_MS / 1000.0).max(0.000_1);
    (-(block_size as f32) / (tau * sample_rate.max(1.0))).exp()
}

fn smooth_value(current: f32, target: f32, smoothing: f32) -> f32 {
    target + (current - target) * smoothing
}

fn compute_coefficients(
    band_type: EqBandType,
    freq_hz: f32,
    gain_db: f32,
    q: f32,
    sample_rate: f32,
) -> BiquadCoefficients {
    let sample_rate = sample_rate.max(1.0);
    let freq_hz = freq_hz.clamp(1.0, sample_rate * 0.45);

    let omega = 2.0 * PI * freq_hz / sample_rate;
    let sin_omega = omega.sin();
    let cos_omega = omega.cos();
    let alpha = sin_omega / (2.0 * q.max(MIN_Q));
    let a = 10.0_f32.powf(gain_db / 40.0);

    let (b0, b1, b2, a0, a1, a2) = match band_type {
        EqBandType::Peak => {
            let b0 = 1.0 + alpha * a;
            let b1 = -2.0 * cos_omega;
            let b2 = 1.0 - alpha * a;
            let a0 = 1.0 + alpha / a;
            let a1 = -2.0 * cos_omega;
            let a2 = 1.0 - alpha / a;
            (b0, b1, b2, a0, a1, a2)
        }
        EqBandType::LowShelf => {
            let sqrt_a = a.sqrt();
            let shelf_alpha =
                sin_omega / 2.0 * ((a + 1.0 / a) * (1.0 / SHELF_SLOPE - 1.0) + 2.0).sqrt();
            let b0 = a * ((a + 1.0) - (a - 1.0) * cos_omega + 2.0 * sqrt_a * shelf_alpha);
            let b1 = 2.0 * a * ((a - 1.0) - (a + 1.0) * cos_omega);
            let b2 = a * ((a + 1.0) - (a - 1.0) * cos_omega - 2.0 * sqrt_a * shelf_alpha);
            let a0 = (a + 1.0) + (a - 1.0) * cos_omega + 2.0 * sqrt_a * shelf_alpha;
            let a1 = -2.0 * ((a - 1.0) + (a + 1.0) * cos_omega);
            let a2 = (a + 1.0) + (a - 1.0) * cos_omega - 2.0 * sqrt_a * shelf_alpha;
            (b0, b1, b2, a0, a1, a2)
        }
        EqBandType::HighShelf => {
            let sqrt_a = a.sqrt();
            let shelf_alpha =
                sin_omega / 2.0 * ((a + 1.0 / a) * (1.0 / SHELF_SLOPE - 1.0) + 2.0).sqrt();
            let b0 = a * ((a + 1.0) + (a - 1.0) * cos_omega + 2.0 * sqrt_a * shelf_alpha);
            let b1 = -2.0 * a * ((a - 1.0) + (a + 1.0) * cos_omega);
            let b2 = a * ((a + 1.0) + (a - 1.0) * cos_omega - 2.0 * sqrt_a * shelf_alpha);
            let a0 = (a + 1.0) - (a - 1.0) * cos_omega + 2.0 * sqrt_a * shelf_alpha;
            let a1 = 2.0 * ((a - 1.0) - (a + 1.0) * cos_omega);
            let a2 = (a + 1.0) - (a - 1.0) * cos_omega - 2.0 * sqrt_a * shelf_alpha;
            (b0, b1, b2, a0, a1, a2)
        }
        EqBandType::Notch => {
            let b0 = 1.0;
            let b1 = -2.0 * cos_omega;
            let b2 = 1.0;
            let a0 = 1.0 + alpha;
            let a1 = -2.0 * cos_omega;
            let a2 = 1.0 - alpha;
            (b0, b1, b2, a0, a1, a2)
        }
        EqBandType::BandPass => {
            let b0 = sin_omega / 2.0;
            let b1 = 0.0;
            let b2 = -sin_omega / 2.0;
            let a0 = 1.0 + alpha;
            let a1 = -2.0 * cos_omega;
            let a2 = 1.0 - alpha;
            (b0, b1, b2, a0, a1, a2)
        }
        EqBandType::LowPass => {
            let b0 = (1.0 - cos_omega) / 2.0;
            let b1 = 1.0 - cos_omega;
            let b2 = (1.0 - cos_omega) / 2.0;
            let a0 = 1.0 + alpha;
            let a1 = -2.0 * cos_omega;
            let a2 = 1.0 - alpha;
            (b0, b1, b2, a0, a1, a2)
        }
        EqBandType::HighPass => {
            let b0 = (1.0 + cos_omega) / 2.0;
            let b1 = -(1.0 + cos_omega);
            let b2 = (1.0 + cos_omega) / 2.0;
            let a0 = 1.0 + alpha;
            let a1 = -2.0 * cos_omega;
            let a2 = 1.0 - alpha;
            (b0, b1, b2, a0, a1, a2)
        }
    };

    let inv_a0 = 1.0 / a0;
    BiquadCoefficients::new(
        b0 * inv_a0,
        b1 * inv_a0,
        b2 * inv_a0,
        a1 * inv_a0,
        a2 * inv_a0,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE_RATE: u32 = 48_000;
    const INPUT: f32 = 0.1;

    fn shelf() -> EqBandParameters {
        let params = EqBandParameters::new(EqBandType::LowShelf, 800.0);
        params.set_gain_db(12.0);
        params.set_enabled(true);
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
    fn bypass_crossfades_and_reaches_exact_dry_audio() {
        let params = shelf();
        let mut band = EqBandState::new(SAMPLE_RATE);
        let mut warm = [INPUT; 2_048];
        band.process(&mut warm, &params, SAMPLE_RATE as f32);
        let wet = warm[warm.len() - 1];
        assert!((wet - INPUT * 10.0_f32.powf(12.0 / 20.0)).abs() < 0.000_1);

        params.set_enabled(false);
        let mut dry = [INPUT; 512];
        band.process(&mut dry, &params, SAMPLE_RATE as f32);
        assert_continuous(&dry, wet);
        assert!(dry[240..]
            .iter()
            .all(|sample| sample.to_bits() == INPUT.to_bits()));

        let original = [0.0_f32, -0.0, -0.123, 0.245, f32::MIN_POSITIVE];
        let mut bypassed = original;
        band.process(&mut bypassed, &params, SAMPLE_RATE as f32);
        for (actual, expected) in bypassed.iter().zip(original) {
            assert_eq!(actual.to_bits(), expected.to_bits());
        }

        params.set_enabled(true);
        let mut restored = [INPUT; 1_024];
        band.process(&mut restored, &params, SAMPLE_RATE as f32);
        assert_continuous(&restored, INPUT);
        assert!((restored[restored.len() - 1] - wet).abs() < 0.000_1);
    }

    #[test]
    fn rapid_bypass_changes_keep_filter_history_and_remain_continuous() {
        let params = shelf();
        let mut band = EqBandState::new(SAMPLE_RATE);
        let mut warm = [INPUT; 2_048];
        band.process(&mut warm, &params, SAMPLE_RATE as f32);
        let mut previous = warm[warm.len() - 1];
        for toggle in 0..100 {
            params.set_enabled(toggle % 2 != 0);
            let mut block = [INPUT; 32];
            band.process(&mut block, &params, SAMPLE_RATE as f32);
            assert_continuous(&block, previous);
            previous = block[block.len() - 1];
            assert!(
                band.last_enabled,
                "the filter should retain its state during a fade"
            );
        }
        params.set_enabled(false);
        let mut dry = [INPUT; 512];
        band.process(&mut dry, &params, SAMPLE_RATE as f32);
        assert_continuous(&dry, previous);
        assert_eq!(dry[dry.len() - 1], INPUT);
    }

    #[test]
    fn filter_type_changes_crossfade_to_the_correct_response() {
        let params = shelf();
        let mut band = EqBandState::new(SAMPLE_RATE);
        let mut warm = [INPUT; 2_048];
        band.process(&mut warm, &params, SAMPLE_RATE as f32);
        let shelf_level = warm[warm.len() - 1];

        params.set_band_type(EqBandType::HighPass);
        let mut high_pass = [INPUT; 1_024];
        band.process(&mut high_pass, &params, SAMPLE_RATE as f32);
        assert_continuous(&high_pass, shelf_level);
        assert!(high_pass[high_pass.len() - 1].abs() < 0.000_01);

        params.set_band_type(EqBandType::LowShelf);
        let mut shelf = [INPUT; 1_024];
        band.process(&mut shelf, &params, SAMPLE_RATE as f32);
        assert_continuous(&shelf, high_pass[high_pass.len() - 1]);
        assert!((shelf[shelf.len() - 1] - shelf_level).abs() < 0.000_1);
    }

    #[test]
    fn rapid_type_changes_coalesce_without_resetting_an_audible_filter() {
        let params = shelf();
        let mut band = EqBandState::new(SAMPLE_RATE);
        let mut warm = [INPUT; 2_048];
        band.process(&mut warm, &params, SAMPLE_RATE as f32);
        let mut previous = warm[warm.len() - 1];
        let types = [EqBandType::HighPass, EqBandType::LowShelf, EqBandType::Peak];
        for change in 0..100 {
            params.set_band_type(types[change % types.len()]);
            let mut block = [INPUT; 32];
            band.process(&mut block, &params, SAMPLE_RATE as f32);
            assert_continuous(&block, previous);
            previous = block[block.len() - 1];
        }

        // A request arriving during the previous fade is accepted by the next
        // block after it settles. The final requested type must not be lost.
        params.set_band_type(EqBandType::HighPass);
        for _ in 0..32 {
            let mut block = [INPUT; 64];
            band.process(&mut block, &params, SAMPLE_RATE as f32);
            assert_continuous(&block, previous);
            previous = block[block.len() - 1];
        }
        assert_eq!(band.last_type, EqBandType::HighPass);
        assert!(previous.abs() < 0.000_01);
    }

    #[test]
    fn bypass_during_a_type_change_finishes_dry_and_reenables_the_latest_type() {
        let params = shelf();
        let mut band = EqBandState::new(SAMPLE_RATE);
        band.process(&mut [INPUT; 2_048], &params, SAMPLE_RATE as f32);
        params.set_band_type(EqBandType::HighPass);
        band.process(&mut [INPUT; 32], &params, SAMPLE_RATE as f32);
        params.set_enabled(false);
        params.set_band_type(EqBandType::LowShelf);
        let mut dry = [INPUT; 512];
        band.process(&mut dry, &params, SAMPLE_RATE as f32);
        assert_eq!(dry[dry.len() - 1], INPUT);
        band.process(&mut [INPUT; 64], &params, SAMPLE_RATE as f32);

        params.set_enabled(true);
        let mut enabled = [INPUT; 1_024];
        band.process(&mut enabled, &params, SAMPLE_RATE as f32);
        assert_continuous(&enabled, INPUT);
        assert_eq!(band.last_type, EqBandType::LowShelf);
        assert!((enabled[enabled.len() - 1] - INPUT * 10.0_f32.powf(12.0 / 20.0)).abs() < 0.000_1);
    }
}
