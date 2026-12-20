use std::sync::Arc;

use rustfft::num_complex::Complex;
use rustfft::{Fft, FftPlanner};

use crate::signal::rta::{RtaState, RtaTarget};

pub struct RtaAnalyzer {
    rta_state: Arc<RtaState>,
    fft_size: usize,
    bands: Vec<std::ops::RangeInclusive<usize>>,
    window: Vec<f32>,
    window_scale: f32,
    input: Vec<f32>,
    input_right: Vec<f32>,
    cursor: usize,
    stereo_input: bool,
    fft: Arc<dyn Fft<f32>>,
    fft_buffer: Vec<Complex<f32>>,
    scratch: Vec<Complex<f32>>,
    spectrum: Vec<f32>,
    bins: Vec<f32>,
    smoothed_bins: Vec<f32>,
    last_request: u64,
}

impl RtaAnalyzer {
    pub fn new(rta_state: Arc<RtaState>, sample_rate: u32) -> Self {
        let fft_size = FFT_SIZE;
        let bin_count = rta_state.bin_count();
        let mut planner = FftPlanner::new();
        let fft = planner.plan_fft_forward(fft_size);
        let scratch_len = fft.get_inplace_scratch_len();
        let window = build_hann_window(fft_size);
        let window_sum: f32 = window.iter().sum();
        let window_scale = if window_sum > 0.0 {
            2.0 / window_sum
        } else {
            1.0 / fft_size.max(1) as f32
        };
        Self {
            rta_state,
            fft_size,
            bands: band_ranges(fft_size / 2, sample_rate as f32, bin_count),
            window,
            window_scale,
            input: vec![0.0; fft_size],
            input_right: vec![0.0; fft_size],
            cursor: 0,
            stereo_input: false,
            fft,
            fft_buffer: vec![Complex::new(0.0, 0.0); fft_size],
            scratch: vec![Complex::new(0.0, 0.0); scratch_len],
            spectrum: vec![0.0; fft_size / 2],
            bins: vec![MIN_DB; bin_count],
            smoothed_bins: vec![MIN_DB; bin_count],
            last_request: 0,
        }
    }

    pub fn reset(&mut self) {
        self.cursor = 0;
        self.input.fill(0.0);
        self.input_right.fill(0.0);
        self.stereo_input = false;
        self.spectrum.fill(0.0);
        self.smoothed_bins.fill(MIN_DB);
        self.last_request = 0;
        self.rta_state.clear();
    }

    fn begin_request(&mut self, target: RtaTarget) -> bool {
        let Some(request) = self.rta_state.request_for(target) else {
            return false;
        };
        if request != self.last_request {
            self.cursor = 0;
            self.smoothed_bins.fill(MIN_DB);
            self.last_request = request;
        }
        true
    }

    pub fn process_target(&mut self, target: RtaTarget, samples: &[f32]) {
        if !self.begin_request(target) {
            return;
        }
        self.stereo_input = false;

        let mut offset = 0;
        while offset < samples.len() {
            let remaining = self.fft_size - self.cursor;
            let to_copy = remaining.min(samples.len() - offset);
            self.input[self.cursor..self.cursor + to_copy]
                .copy_from_slice(&samples[offset..offset + to_copy]);
            self.cursor += to_copy;
            offset += to_copy;

            if self.cursor >= self.fft_size {
                self.cursor = 0;
                self.compute_fft();
            }
        }
    }

    pub fn process_target_stereo(&mut self, target: RtaTarget, left: &[f32], right: &[f32]) {
        if left.len() != right.len() || !self.begin_request(target) {
            return;
        }
        self.stereo_input = true;

        let mut offset = 0;
        while offset < left.len() {
            let remaining = self.fft_size - self.cursor;
            let to_copy = remaining.min(left.len() - offset);
            self.input[self.cursor..self.cursor + to_copy]
                .copy_from_slice(&left[offset..offset + to_copy]);
            self.input_right[self.cursor..self.cursor + to_copy]
                .copy_from_slice(&right[offset..offset + to_copy]);
            self.cursor += to_copy;
            offset += to_copy;

            if self.cursor >= self.fft_size {
                self.cursor = 0;
                self.compute_fft();
            }
        }
    }

    fn compute_fft(&mut self) {
        fill_fft_buffer(&mut self.fft_buffer, &self.input, &self.window);
        self.fft
            .process_with_scratch(&mut self.fft_buffer, &mut self.scratch);

        if self.stereo_input {
            for (index, slot) in self.spectrum.iter_mut().enumerate() {
                let magnitude = self.fft_buffer[index].norm() * self.window_scale;
                *slot = magnitude * magnitude;
            }

            fill_fft_buffer(&mut self.fft_buffer, &self.input_right, &self.window);
            self.fft
                .process_with_scratch(&mut self.fft_buffer, &mut self.scratch);
            for (index, slot) in self.spectrum.iter_mut().enumerate() {
                let magnitude = self.fft_buffer[index].norm() * self.window_scale;
                *slot = ((*slot + magnitude * magnitude) * 0.5).sqrt();
            }
        } else {
            for (index, slot) in self.spectrum.iter_mut().enumerate() {
                *slot = self.fft_buffer[index].norm() * self.window_scale;
            }
        }

        for (range, output) in self.bands.iter().zip(&mut self.bins) {
            let values = &self.spectrum[range.clone()];
            let avg = values.iter().sum::<f32>() / values.len() as f32;
            *output = (20.0 * avg.max(1e-8).log10()).clamp(MIN_DB, MAX_DB);
        }

        for (index, value) in self.bins.iter().enumerate() {
            let smoothed = self.smoothed_bins[index] * SMOOTHING + value * (1.0 - SMOOTHING);
            self.smoothed_bins[index] = smoothed;
        }

        self.rta_state
            .set_bins(self.last_request, &self.smoothed_bins);
    }
}

const FFT_SIZE: usize = 1024;
const MIN_FREQ: f32 = 20.0;
const MAX_FREQ: f32 = 22_000.0;
const MIN_DB: f32 = -80.0;
const MAX_DB: f32 = 0.0;
const SMOOTHING: f32 = 0.65;

fn fill_fft_buffer(buffer: &mut [Complex<f32>], input: &[f32], window: &[f32]) {
    for ((slot, sample), window_value) in buffer.iter_mut().zip(input).zip(window) {
        slot.re = sample * window_value;
        slot.im = 0.0;
    }
}

fn build_hann_window(size: usize) -> Vec<f32> {
    if size <= 1 {
        return vec![1.0; size];
    }
    let denom = (size - 1) as f32;
    (0..size)
        .map(|i| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / denom).cos())
        .collect()
}

fn band_ranges(
    fft_bins: usize,
    sample_rate: f32,
    bin_count: usize,
) -> Vec<std::ops::RangeInclusive<usize>> {
    let nyquist = (sample_rate * 0.5) - 1.0;
    let max_freq = MAX_FREQ.min(nyquist.max(MIN_FREQ));
    let log_min = MIN_FREQ.ln();
    let log_max = max_freq.ln();
    (0..bin_count)
        .map(|bar| {
            let t0 = bar as f32 / bin_count as f32;
            let t1 = (bar + 1) as f32 / bin_count as f32;
            let f0 = (log_min + (log_max - log_min) * t0).exp();
            let f1 = (log_min + (log_max - log_min) * t1).exp();
            let bin0 = ((f0 / nyquist) * fft_bins as f32).floor() as usize;
            let bin1 = ((f1 / nyquist) * fft_bins as f32).ceil() as usize;
            let start = bin0.min(fft_bins - 1);
            let end = bin1.min(fft_bins - 1).max(start);

            start..=end
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::RtaAnalyzer;
    use crate::signal::rta::{RtaState, RtaTarget, RtaTargetKind};
    use std::f32::consts::TAU;
    use std::sync::Arc;

    #[test]
    fn processing_reuses_all_work_buffers() {
        let state = Arc::new(RtaState::new(48));
        state.set_target(RtaTargetKind::Channel, 0);
        let mut analyzer = RtaAnalyzer::new(state, 48_000);
        let pointers = (
            analyzer.fft_buffer.as_ptr(),
            analyzer.scratch.as_ptr(),
            analyzer.spectrum.as_ptr(),
            analyzer.bins.as_ptr(),
        );
        let input = vec![0.25; 4_096];
        analyzer.process_target(
            RtaTarget {
                kind: RtaTargetKind::Channel,
                index: 0,
            },
            &input,
        );

        assert_eq!(pointers.0, analyzer.fft_buffer.as_ptr());
        assert_eq!(pointers.1, analyzer.scratch.as_ptr());
        assert_eq!(pointers.2, analyzer.spectrum.as_ptr());
        assert_eq!(pointers.3, analyzer.bins.as_ptr());
    }

    #[test]
    fn opposite_polarity_stereo_does_not_cancel() {
        let state = Arc::new(RtaState::new(48));
        let mut analyzer = RtaAnalyzer::new(state.clone(), 48_000);
        let left: Vec<f32> = (0..4_096)
            .map(|index| (TAU * 1_000.0 * index as f32 / 48_000.0).sin() * 0.5)
            .collect();
        let right: Vec<f32> = left.iter().map(|sample| -*sample).collect();
        state.set_target(RtaTargetKind::Master, 0);
        analyzer.process_target_stereo(
            RtaTarget {
                kind: RtaTargetKind::Master,
                index: 0,
            },
            &left,
            &right,
        );

        let snapshot = state.snapshot();
        assert!(snapshot.bins.iter().copied().fold(MIN_DB, f32::max) > -60.0);
    }

    const MIN_DB: f32 = -80.0;

    #[test]
    fn reopening_the_same_rta_source_waits_for_a_fresh_window() {
        let state = Arc::new(RtaState::new(48));
        let mut analyzer = RtaAnalyzer::new(state.clone(), 48_000);
        state.set_target(RtaTargetKind::Channel, 11);
        let source = state.target();
        analyzer.process_target(source, &[0.5; 1536]);
        assert!(state.snapshot().bins.iter().any(|v| *v > MIN_DB));
        let old = analyzer.last_request;
        state.set_target(RtaTargetKind::None, 0);
        state.set_target(source.kind, source.index);
        // A completed FFT from the first visit can arrive after the next request.
        state.set_bins(old, &[0.0; 48]);
        assert!(state.snapshot().bins.is_empty());
        analyzer.process_target(source, &[0.0; 512]);
        assert!(state.snapshot().bins.is_empty());
        state.set_target(source.kind, source.index);
        analyzer.process_target(source, &[0.0; 512]);
        assert_eq!(state.snapshot().bins, [MIN_DB; 48]);
    }

    #[test]
    fn stale_audio_block_cannot_reselect_a_channel_or_relabel_its_spectrum() {
        let state = Arc::new(RtaState::new(48));
        let mut analyzer = RtaAnalyzer::new(state.clone(), 48_000);
        state.set_target(RtaTargetKind::Channel, 17);
        let old = state.target();
        state.set_target(RtaTargetKind::Bus, 3);
        analyzer.process_target(old, &[0.5; 1024]);
        let next = state.snapshot();
        assert_eq!(
            next.target,
            RtaTarget {
                kind: RtaTargetKind::Bus,
                index: 3
            }
        );
        assert!(next.bins.is_empty());
        analyzer.process_target(next.target, &[0.25; 1024]);
        assert_eq!(state.snapshot().bins.len(), 48);
        state.set_target(RtaTargetKind::None, 0);
        assert!(state.snapshot().bins.is_empty());
    }
}
