const PHASES: usize = 512;
const BASE_TAPS: usize = 112;
const MAX_TAPS: usize = 2048;
const MIN_RATIO_SCALE: f64 = 0.995;
const MAX_RATIO_SCALE: f64 = 1.005;

/// Fixed-memory, band-limited fractional-delay interpolation. The Blackman
/// windowed-sinc table is constructed on the control thread, never in a callback.
/// See Julius O. Smith, Physical Audio Signal Processing, "Windowed Sinc
/// Interpolation": https://www.dsprelated.com/freebooks/pasp/Windowed_Sinc_Interpolation.html
pub struct FrameResampler {
    channels: usize,
    base_ratio: f64,
    current_ratio: f64,
    position: f64,
    samples: Vec<f32>,
    kernels: Vec<f32>,
    taps: usize,
    left: usize,
    capacity: usize,
    head: usize,
    len: usize,
    started: bool,
}

impl FrameResampler {
    pub fn new(channels: usize, source_rate: u32, target_rate: u32) -> Self {
        let channels = channels.max(1);
        let base_ratio = source_rate.max(1) as f64 / target_rate.max(1) as f64;
        let worst_ratio = (base_ratio * MAX_RATIO_SCALE).max(1.0);
        let taps = ((BASE_TAPS as f64 * worst_ratio).ceil() as usize).clamp(BASE_TAPS, MAX_TAPS);
        let taps = (taps + 1) & !1;
        let left = taps / 2 - 1;
        let advance = (worst_ratio.ceil() as usize).clamp(1, 64);
        let capacity = (taps + advance + 1).next_power_of_two();
        // Cover the full clock-correction range without modulating the filter
        // response as the drift controller moves.
        let cutoff = 0.95 / worst_ratio;
        Self {
            channels,
            base_ratio,
            current_ratio: base_ratio,
            position: left as f64,
            samples: vec![0.0; channels * capacity],
            kernels: build_kernels(taps, left, cutoff),
            taps,
            left,
            capacity,
            head: 0,
            len: 0,
            started: false,
        }
    }

    pub fn base_ratio(&self) -> f64 {
        self.base_ratio
    }

    /// Correct independent device clocks within ±0.5%, matching both live
    /// adapters. Larger speed changes belong in the nominal source/target rate;
    /// this bound also defines the anti-alias filter's worst-case cutoff.
    pub fn set_ratio_scale(&mut self, scale: f64) {
        let scale = if scale.is_finite() {
            scale.clamp(MIN_RATIO_SCALE, MAX_RATIO_SCALE)
        } else {
            1.0
        };
        self.current_ratio = self.base_ratio * scale;
    }

    pub fn reset(&mut self) {
        self.current_ratio = self.base_ratio;
        self.position = self.left as f64;
        self.head = 0;
        self.len = 0;
        self.started = false;
    }

    pub fn buffered_frames(&self) -> usize {
        self.len
    }

    /// FIR history/lookahead plus enough input for the next advance. The first
    /// output remains at source time zero; unavailable past is extended with the
    /// first frame. Filtering can change the first output's sample value.
    pub fn required_input_frames(&self) -> usize {
        let start = (self.position.floor() as usize).saturating_sub(self.left);
        let advance = (self.current_ratio.ceil() as usize).clamp(1, 64);
        start
            .saturating_add(self.taps)
            .saturating_add(advance)
            .min(self.capacity)
    }

    pub fn push_frame(&mut self, frame: &[f32]) -> bool {
        if frame.len() != self.channels || self.len >= self.capacity {
            return false;
        }
        if !self.started {
            for _ in 0..self.left {
                self.append(frame);
            }
            self.started = true;
        }
        self.append(frame);
        true
    }

    pub fn push_silence_frame(&mut self) {
        if self.len >= self.capacity {
            return;
        }
        let count = if self.started { 1 } else { self.left + 1 };
        for _ in 0..count {
            let base = ((self.head + self.len) & (self.capacity - 1)) * self.channels;
            self.samples[base..base + self.channels].fill(0.0);
            self.len += 1;
        }
        self.started = true;
    }

    pub fn output_frame(&mut self, output: &mut [f32]) -> bool {
        if output.len() != self.channels {
            return false;
        }
        output.fill(0.0);
        let index = self.position.floor() as usize;
        let start = index.saturating_sub(self.left);
        if index < self.left || start.saturating_add(self.taps) > self.len {
            return false;
        }

        let phase_position = (self.position - index as f64) * PHASES as f64;
        let phase = (phase_position.floor() as usize).min(PHASES - 1);
        let fraction = (phase_position - phase as f64) as f32;
        let first = &self.kernels[phase * self.taps..(phase + 1) * self.taps];
        let second = &self.kernels[(phase + 1) * self.taps..(phase + 2) * self.taps];
        if self.channels == 2 {
            let mut left = 0.0;
            let mut right = 0.0;
            for tap in 0..self.taps {
                let coefficient = first[tap] + (second[tap] - first[tap]) * fraction;
                let base = ((self.head + start + tap) & (self.capacity - 1)) * 2;
                left += self.samples[base] * coefficient;
                right += self.samples[base + 1] * coefficient;
            }
            output[0] = left;
            output[1] = right;
        } else if self.channels == 1 {
            let mut sum = 0.0;
            for tap in 0..self.taps {
                let coefficient = first[tap] + (second[tap] - first[tap]) * fraction;
                let index = (self.head + start + tap) & (self.capacity - 1);
                sum += self.samples[index] * coefficient;
            }
            output[0] = sum;
        } else if self.channels == 32 {
            // Keep the X-USB's complete frame in fixed-width accumulators.
            // This lets LLVM vectorize across channels without changing the
            // coefficient table, tap order or clock correction.
            let frames = self.samples.as_chunks::<32>().0;
            let mut sums = [0.0; 32];
            for tap in 0..self.taps {
                let coefficient = first[tap] + (second[tap] - first[tap]) * fraction;
                let frame = &frames[(self.head + start + tap) & (self.capacity - 1)];
                for (sum, input) in sums.iter_mut().zip(frame) {
                    *sum += input * coefficient;
                }
            }
            output.copy_from_slice(&sums);
        } else {
            for tap in 0..self.taps {
                let coefficient = first[tap] + (second[tap] - first[tap]) * fraction;
                let base = ((self.head + start + tap) & (self.capacity - 1)) * self.channels;
                // Adjacent channels share coefficients and contiguous storage.
                for (sample, input) in output
                    .iter_mut()
                    .zip(&self.samples[base..base + self.channels])
                {
                    *sample += input * coefficient;
                }
            }
        }
        for sample in output.iter_mut() {
            if !sample.is_finite() {
                *sample = 0.0;
            }
        }
        // Preserve legitimate intersample peaks; output protection owns limiting.
        self.position += self.current_ratio;
        let remove = (self.position.floor() as usize)
            .saturating_sub(self.left)
            .min(self.len.saturating_sub(self.left));
        self.head = (self.head + remove) & (self.capacity - 1);
        self.len -= remove;
        self.position -= remove as f64;
        true
    }

    fn append(&mut self, frame: &[f32]) {
        let base = ((self.head + self.len) & (self.capacity - 1)) * self.channels;
        for (target, sample) in self.samples[base..base + self.channels]
            .iter_mut()
            .zip(frame)
        {
            *target = if sample.is_finite() { *sample } else { 0.0 };
        }
        self.len += 1;
    }
}

fn build_kernels(taps: usize, left: usize, cutoff: f64) -> Vec<f32> {
    let mut kernels = vec![0.0; (PHASES + 1) * taps];
    let radius = taps as f64 / 2.0;
    for phase in 0..=PHASES {
        let fraction = phase as f64 / PHASES as f64;
        let row = &mut kernels[phase * taps..(phase + 1) * taps];
        let mut sum = 0.0_f64;
        for (tap, coefficient) in row.iter_mut().enumerate() {
            let distance = tap as f64 - left as f64 - fraction;
            let window_position = distance / radius;
            let window = if window_position.abs() >= 1.0 {
                0.0
            } else {
                0.42 + 0.5 * (std::f64::consts::PI * window_position).cos()
                    + 0.08 * (2.0 * std::f64::consts::PI * window_position).cos()
            };
            let angle = std::f64::consts::PI * cutoff * distance;
            let sinc = if angle.abs() < 1e-12 {
                1.0
            } else {
                angle.sin() / angle
            };
            let value = cutoff * sinc * window;
            *coefficient = value as f32;
            sum += value;
        }
        for coefficient in row {
            *coefficient = (*coefficient as f64 / sum) as f32;
        }
    }
    kernels
}

#[cfg(test)]
mod tests {
    use super::*;

    fn render(
        source: u32,
        target: u32,
        scale: f64,
        frames: usize,
        input: impl Fn(usize) -> f32,
    ) -> Vec<f32> {
        let mut resampler = FrameResampler::new(1, source, target);
        resampler.set_ratio_scale(scale);
        let mut input_index = 0;
        let mut output = Vec::with_capacity(frames);
        let mut frame = [0.0];
        for _ in 0..frames {
            while resampler.buffered_frames() < resampler.required_input_frames() {
                assert!(resampler.push_frame(&[input(input_index)]));
                input_index += 1;
            }
            assert!(resampler.output_frame(&mut frame));
            output.push(frame[0]);
        }
        output
    }

    fn tone_gain_db(source: u32, target: u32, frequency: f64, scale: f64) -> f64 {
        let output = render(source, target, scale, 16_384, |index| {
            (2.0 * std::f64::consts::PI * frequency * index as f64 / source as f64).sin() as f32
        });
        let tail = &output[1_024..];
        let power = tail
            .iter()
            .map(|sample| (*sample as f64).powi(2))
            .sum::<f64>()
            / tail.len() as f64;
        10.0 * (2.0 * power).max(1e-24).log10()
    }

    #[test]
    fn dc_gain_and_first_output_time_are_preserved() {
        for (source, target) in [(48_000, 48_000), (48_000, 44_100), (96_000, 48_000)] {
            for sample in render(source, target, 1.0, 128, |_| 0.25) {
                assert!((sample - 0.25).abs() < 0.000_001);
            }
            let ramp = render(source, target, 1.0, 256, |index| index as f32 / 1_000.0);
            for (index, sample) in ramp.iter().enumerate().skip(128) {
                let expected = index as f64 * source as f64 / target as f64 / 1_000.0;
                assert!((*sample as f64 - expected).abs() < 0.000_01);
            }
        }
    }

    #[test]
    fn audible_passband_stays_flat_at_common_device_rates() {
        for (source, target) in [
            (48_000, 48_000),
            (48_000, 44_100),
            (96_000, 48_000),
            (44_100, 48_000),
        ] {
            for scale in [MIN_RATIO_SCALE, 1.0, MAX_RATIO_SCALE] {
                for frequency in [100.0, 1_000.0, 10_000.0, 18_000.0, 20_000.0] {
                    let gain = tone_gain_db(source, target, frequency, scale);
                    assert!(
                        gain.abs() < 0.1,
                        "{source}->{target}, scale {scale}, {frequency}Hz: {gain}dB"
                    );
                }
            }
        }
    }

    #[test]
    fn downsampling_rejects_frequencies_above_the_destination_nyquist() {
        for (source, target, frequencies) in [
            (48_000, 44_100, [22_100.0, 23_000.0, 23_800.0]),
            (96_000, 48_000, [24_100.0, 30_000.0, 40_000.0]),
        ] {
            for scale in [MIN_RATIO_SCALE, 1.0, MAX_RATIO_SCALE] {
                for frequency in frequencies.into_iter().chain([
                    target as f64 / (2.0 * scale) + 1.0,
                    target as f64 / (2.0 * scale) + 100.0,
                ]) {
                    let gain = tone_gain_db(source, target, frequency, scale);
                    assert!(
                        gain < -65.0,
                        "{source}->{target}, scale {scale}, {frequency}Hz: {gain}dB"
                    );
                }
            }
        }
    }

    #[test]
    fn changing_drift_keeps_the_correct_continuous_phase() {
        let mut resampler = FrameResampler::new(1, 48_000, 48_000);
        let tone =
            |position: f64| (2.0 * std::f64::consts::PI * 1_000.0 * position / 48_000.0).sin();
        let mut input_index = 0;
        let mut position = 0.0;
        let mut frame = [0.0];
        for index in 0..20_000 {
            let scale = 1.0 + 0.005 * (index as f64 / 1_000.0).sin();
            resampler.set_ratio_scale(scale);
            while resampler.buffered_frames() < resampler.required_input_frames() {
                assert!(resampler.push_frame(&[tone(input_index as f64) as f32]));
                input_index += 1;
            }
            assert!(resampler.output_frame(&mut frame));
            if index > 256 {
                assert!((frame[0] as f64 - tone(position)).abs() < 0.0001);
            }
            position += scale;
        }
    }

    #[test]
    fn legitimate_intersample_overshoot_is_not_clipped() {
        let output = render(44_100, 48_000, 1.0, 2_048, |index| {
            if index < 1_000 {
                0.0
            } else {
                1.0
            }
        });
        assert!(output.iter().any(|sample| *sample > 1.01));
        assert!(output.iter().any(|sample| *sample < -0.01));
        assert!(output.iter().all(|sample| sample.is_finite()));
    }

    #[test]
    fn interpolation_is_linear_even_when_sources_create_overshoot() {
        let a = |index: usize| if index < 1_000 { -0.4 } else { 0.9 };
        let b = |index: usize| (index as f32 * 0.73).sin() * 0.8;
        let first = render(48_000, 44_100, 1.0, 2_048, a);
        let second = render(48_000, 44_100, 1.0, 2_048, b);
        let combined = render(48_000, 44_100, 1.0, 2_048, |index| a(index) + b(index));
        for ((first, second), combined) in first.iter().zip(second).zip(combined) {
            assert!((first + second - combined).abs() < 0.000_002);
        }
    }

    #[test]
    fn mono_stereo_and_32_channel_paths_keep_channels_independent() {
        let input = |index: usize| (index as f32 * 0.73).sin() * 0.6;
        let reference = render(48_000, 44_100, 1.0, 2_048, input);
        for channels in [1, 2, 32] {
            let gains: Vec<f32> = (0..channels)
                .map(|channel| (channel as f32 - channels as f32 / 2.0) / channels as f32)
                .collect();
            let mut resampler = FrameResampler::new(channels, 48_000, 44_100);
            let mut input_frame = vec![0.0; channels];
            let mut output_frame = vec![0.0; channels];
            let mut input_index = 0;
            for expected in &reference {
                while resampler.buffered_frames() < resampler.required_input_frames() {
                    for (sample, gain) in input_frame.iter_mut().zip(&gains) {
                        *sample = input(input_index) * gain;
                    }
                    input_index += 1;
                    assert!(resampler.push_frame(&input_frame));
                }
                assert!(resampler.output_frame(&mut output_frame));
                for (sample, gain) in output_frame.iter().zip(&gains) {
                    assert!((*sample - expected * gain).abs() < 0.000_001);
                }
            }
        }
    }

    #[test]
    fn fixed_width_path_matches_generic_accumulation_at_every_sample() {
        for rate in [44_100, 48_000, 96_000] {
            let mut fixed = FrameResampler::new(32, rate, 48_000);
            let mut generic = FrameResampler::new(33, rate, 48_000);
            let mut time = 0_f32;
            let mut actual = [0.0; 32];
            let mut expected = [0.0; 33];
            for step in 0..512 {
                let scale = if step % 96 < 48 { 1.005 } else { 0.995 };
                fixed.set_ratio_scale(scale);
                generic.set_ratio_scale(scale);
                while fixed.buffered_frames() < fixed.required_input_frames() {
                    let frame: [f32; 33] = std::array::from_fn(|i| (time * (i + 1) as f32).sin());
                    assert!(fixed.push_frame(&frame[..32]));
                    assert!(generic.push_frame(&frame));
                    time += 0.019;
                }
                assert!(fixed.output_frame(&mut actual));
                assert!(generic.output_frame(&mut expected));
                assert_eq!(actual.as_slice(), &expected[..32]);
            }
        }
    }

    #[test]
    fn storage_is_fixed_across_streaming_reset_and_invalid_input() {
        let mut resampler = FrameResampler::new(2, 48_000, 44_100);
        let sample_pointer = resampler.samples.as_ptr();
        let kernel_pointer = resampler.kernels.as_ptr();
        while resampler.push_frame(&[f32::NAN, f32::INFINITY]) {}
        assert_eq!(resampler.buffered_frames(), resampler.capacity);
        let mut frame = [1.0; 2];
        assert!(resampler.output_frame(&mut frame));
        assert_eq!(frame, [0.0, 0.0]);
        for _ in 0..1_000 {
            resampler.reset();
            resampler.set_ratio_scale(f64::NAN);
            while resampler.buffered_frames() < resampler.required_input_frames() {
                resampler.push_silence_frame();
            }
            assert!(resampler.output_frame(&mut frame));
            assert_eq!(resampler.samples.as_ptr(), sample_pointer);
            assert_eq!(resampler.kernels.as_ptr(), kernel_pointer);
        }
    }

    #[test]
    fn large_downsample_ratio_keeps_making_progress() {
        let output = render(192_000, 8_000, MAX_RATIO_SCALE, 100, |_| 0.5);
        assert!(output.iter().all(|sample| (sample - 0.5).abs() < 0.000_01));
    }

    #[test]
    fn clock_correction_cannot_exceed_the_filter_design_range() {
        let mut resampler = FrameResampler::new(1, 48_000, 44_100);
        for (scale, expected) in [
            (0.5, MIN_RATIO_SCALE),
            (2.0, MAX_RATIO_SCALE),
            (f64::NAN, 1.0),
        ] {
            resampler.set_ratio_scale(scale);
            assert_eq!(resampler.current_ratio, resampler.base_ratio * expected);
        }
    }

    /// Run on the target iMac with `cargo test --release -p
    /// mxyzptlk_audio_engine measure_resampler_cpu -- --ignored --nocapture`.
    /// This excludes constructor/table generation and measures only streaming.
    #[test]
    #[ignore = "manual release-mode CPU measurement, not a timing assertion"]
    fn measure_resampler_cpu() {
        use std::{hint::black_box, time::Instant};
        for (channels, source, target) in [
            (32, 48_000, 48_000),
            (32, 48_000, 44_100),
            (32, 96_000, 48_000),
            (2, 48_000, 44_100),
        ] {
            let mut resampler = FrameResampler::new(channels, source, target);
            let input: Vec<f32> = (0..channels).map(|index| index as f32 / 64.0).collect();
            let mut output = vec![0.0; channels];
            let start = Instant::now();
            for index in 0..target * 10 {
                if index % 64 == 0 {
                    resampler.set_ratio_scale(if index % 128 == 0 { 1.002 } else { 0.998 });
                }
                while resampler.buffered_frames() < resampler.required_input_frames() {
                    assert!(resampler.push_frame(black_box(&input)));
                }
                assert!(resampler.output_frame(black_box(&mut output)));
                black_box(&output);
            }
            let elapsed = start.elapsed().as_secs_f64();
            println!(
                "{channels}ch {source}->{target}: {:.1} ms / 10s audio = {:.2}% one core",
                elapsed * 1_000.0,
                elapsed * 10.0
            );
        }
    }
}
