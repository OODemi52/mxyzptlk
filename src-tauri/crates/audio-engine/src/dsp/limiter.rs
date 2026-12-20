/// A stereo-linked lookahead limiter.
///
/// Incoming samples are delayed briefly while the limiter examines every
/// pending frame. Gain reduction attacks immediately and releases smoothly,
/// avoiding the block-to-block gain jumps of a block peak normalizer.
pub struct Limiter {
    threshold: f32,
    gain: f32,
    release_coeff: f32,
    delay_left: Vec<f32>,
    delay_right: Vec<f32>,
    write_index: usize,
}

impl Limiter {
    pub fn new(threshold: f32) -> Self {
        Self::with_sample_rate(threshold, 48_000)
    }

    pub fn with_sample_rate(threshold: f32, sample_rate: u32) -> Self {
        const LOOKAHEAD_MS: f32 = 1.0;
        const RELEASE_MS: f32 = 80.0;

        let sample_rate = sample_rate.max(1) as f32;
        let lookahead = ((sample_rate * LOOKAHEAD_MS) / 1000.0).round().max(1.0) as usize;
        let delay_len = lookahead + 1;
        let release_seconds = RELEASE_MS / 1000.0;
        let release_coeff = (-1.0 / (release_seconds * sample_rate)).exp();

        Self {
            threshold: sanitize_threshold(threshold),
            gain: 1.0,
            release_coeff,
            delay_left: vec![0.0; delay_len],
            delay_right: vec![0.0; delay_len],
            write_index: 0,
        }
    }

    pub fn set_threshold(&mut self, threshold: f32) {
        self.threshold = sanitize_threshold(threshold);
    }

    pub fn reset(&mut self) {
        self.gain = 1.0;
        self.write_index = 0;
        self.delay_left.fill(0.0);
        self.delay_right.fill(0.0);
    }

    pub fn latency_frames(&self) -> usize {
        self.delay_left.len().saturating_sub(1)
    }

    pub fn apply(&mut self, buffer: &mut [f32]) -> f32 {
        let mut minimum_gain = 1.0_f32;
        for sample in buffer {
            let (output, _, gain) = self.process_frame(*sample, 0.0);
            *sample = output;
            minimum_gain = minimum_gain.min(gain);
        }
        minimum_gain
    }

    pub fn apply_stereo(&mut self, left: &mut [f32], right: &mut [f32]) -> f32 {
        let mut minimum_gain = 1.0_f32;
        for (left_sample, right_sample) in left.iter_mut().zip(right.iter_mut()) {
            let (output_left, output_right, gain) = self.process_frame(*left_sample, *right_sample);
            *left_sample = output_left;
            *right_sample = output_right;
            minimum_gain = minimum_gain.min(gain);
        }
        minimum_gain
    }

    fn process_frame(&mut self, left: f32, right: f32) -> (f32, f32, f32) {
        let left = finite_or_zero(left);
        let right = finite_or_zero(right);
        self.delay_left[self.write_index] = left;
        self.delay_right[self.write_index] = right;

        let mut pending_peak = 0.0_f32;
        for (&pending_left, &pending_right) in self.delay_left.iter().zip(&self.delay_right) {
            pending_peak = pending_peak
                .max(pending_left.abs())
                .max(pending_right.abs());
        }

        let target_gain = if pending_peak > self.threshold {
            self.threshold / pending_peak
        } else {
            1.0
        };

        if target_gain < self.gain {
            self.gain = target_gain;
        } else {
            self.gain = target_gain + self.release_coeff * (self.gain - target_gain);
        }
        self.gain = self.gain.clamp(0.0, 1.0);

        let read_index = (self.write_index + 1) % self.delay_left.len();
        let output_left = self.delay_left[read_index] * self.gain;
        let output_right = self.delay_right[read_index] * self.gain;
        self.write_index = read_index;

        (output_left, output_right, self.gain)
    }
}

fn sanitize_threshold(threshold: f32) -> f32 {
    if threshold.is_finite() {
        threshold.clamp(1.0e-6, 1.0)
    } else {
        1.0
    }
}

fn finite_or_zero(value: f32) -> f32 {
    if value.is_finite() {
        value
    } else {
        0.0
    }
}

#[cfg(test)]
mod tests {
    use super::Limiter;

    #[test]
    fn lookahead_contains_an_impulse() {
        let mut limiter = Limiter::with_sample_rate(0.5, 1_000);
        let latency = limiter.latency_frames();
        let mut left = vec![0.0; latency + 4];
        let mut right = vec![0.0; latency + 4];
        left[0] = 2.0;

        limiter.apply_stereo(&mut left, &mut right);

        assert!(left.iter().all(|sample| sample.abs() <= 0.500_001));
        assert!((left[latency] - 0.5).abs() < 0.000_1);
    }

    #[test]
    fn gain_reduction_is_stereo_linked() {
        let mut limiter = Limiter::with_sample_rate(0.5, 1_000);
        let latency = limiter.latency_frames();
        let mut left = vec![0.0; latency + 4];
        let mut right = vec![0.0; latency + 4];
        left[0] = 0.5;
        right[0] = 2.0;

        limiter.apply_stereo(&mut left, &mut right);

        assert!((left[latency] - 0.125).abs() < 0.000_1);
        assert!((right[latency] - 0.5).abs() < 0.000_1);
    }

    #[test]
    fn non_finite_samples_do_not_escape() {
        let mut limiter = Limiter::new(0.9);
        let mut buffer = [f32::NAN, f32::INFINITY, -f32::INFINITY];
        limiter.apply(&mut buffer);
        assert!(buffer.iter().all(|sample| sample.is_finite()));
    }
}
