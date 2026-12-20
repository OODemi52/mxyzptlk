use crate::dsp::smoothing::Smoother;
use crate::state::ReverbParameters;

struct Delay {
    samples: Vec<f32>,
    cursor: usize,
    low_pass: f32,
    feedback: f32,
}

impl Delay {
    fn new(frames: usize) -> Self {
        Self {
            samples: vec![0.0; frames.max(1)],
            cursor: 0,
            low_pass: 0.0,
            feedback: 0.0,
        }
    }
    fn reset(&mut self) {
        self.samples.fill(0.0);
        self.cursor = 0;
        self.low_pass = 0.0;
    }
    fn comb(&mut self, input: f32, damping: f32) -> f32 {
        let delayed = self.samples[self.cursor];
        self.low_pass = clean(delayed * (1.0 - damping) + self.low_pass * damping);
        self.samples[self.cursor] = clean(input + self.low_pass * self.feedback);
        self.cursor = (self.cursor + 1) % self.samples.len();
        delayed
    }
    fn diffuse(&mut self, input: f32) -> f32 {
        let delayed = self.samples[self.cursor];
        let output = delayed - input * 0.5;
        self.samples[self.cursor] = clean(input + output * 0.5);
        self.cursor = (self.cursor + 1) % self.samples.len();
        clean(output)
    }
}

/// One shared mono-send/stereo-return reverb, before the master fader/limiter.
/// Delay memory is fixed at engine creation. Independent delay lengths give the
/// return width; damped feedback controls decay without ever feeding the mixer.
pub struct Reverb {
    left: Vec<Delay>,
    right: Vec<Delay>,
    left_diffusion: Vec<Delay>,
    right_diffusion: Vec<Delay>,
    gain: Smoother,
    send: Smoother,
    sample_rate: f32,
    previous_input: f32,
    high_pass: f32,
    high_pass_coefficient: f32,
    decay: f32,
}

impl Reverb {
    pub fn new(sample_rate: u32) -> Self {
        let rate = sample_rate.max(1) as f32;
        let scale = rate / 48_000.0;
        let combs = [1213, 1297, 1399, 1471, 1553, 1637, 1747, 1867];
        let diffusion = [601, 467, 359, 241];
        let delays = |lengths: &[usize], spread| {
            lengths
                .iter()
                .map(|length| Delay::new(((*length + spread) as f32 * scale).round() as usize))
                .collect()
        };
        Self {
            left: delays(&combs, 0),
            right: delays(&combs, 29),
            left_diffusion: delays(&diffusion, 0),
            right_diffusion: delays(&diffusion, 29),
            gain: Smoother::new(0.0, sample_rate, 10.0),
            send: Smoother::new(0.0, sample_rate, 10.0),
            sample_rate: rate,
            previous_input: 0.0,
            high_pass: 0.0,
            high_pass_coefficient: (-2.0 * std::f32::consts::PI * 120.0 / rate).exp(),
            decay: 0.0,
        }
    }

    /// Discard the previous source's tail without changing settings or storage.
    /// Used when leaving playback, not for ordinary live input recovery.
    pub fn reset(&mut self) {
        for delay in self
            .left
            .iter_mut()
            .chain(&mut self.right)
            .chain(&mut self.left_diffusion)
            .chain(&mut self.right_diffusion)
        {
            delay.reset();
        }
        self.previous_input = 0.0;
        self.high_pass = 0.0;
        self.gain = Smoother::new(0.0, self.sample_rate as u32, 10.0);
        self.send = Smoother::new(0.0, self.sample_rate as u32, 10.0);
    }

    pub fn add_return(
        &mut self,
        input: Option<&[f32]>,
        left: &mut [f32],
        right: &mut [f32],
        parameters: &ReverbParameters,
    ) {
        self.add_return_with_meter(input, left, right, parameters, None);
    }

    pub(crate) fn add_return_with_meter(
        &mut self,
        input: Option<&[f32]>,
        left: &mut [f32],
        right: &mut [f32],
        parameters: &ReverbParameters,
        mut peaks: Option<&mut [f32; 2]>,
    ) {
        let enabled = parameters.enabled() && input.is_some();
        self.send.set_target(if enabled { 1.0 } else { 0.0 });
        let gain = if enabled {
            10.0_f32.powf(parameters.return_gain_db() / 20.0)
        } else {
            0.0
        };
        self.gain.set_target(gain);
        let decay = parameters.decay_seconds().clamp(0.2, 8.0);
        if decay != self.decay {
            for delay in self.left.iter_mut().chain(&mut self.right) {
                // -60 dB after decay seconds for an undamped comb loop.
                delay.feedback = 10.0_f32
                    .powf(-3.0 * delay.samples.len() as f32 / (self.sample_rate * decay))
                    .min(0.9995);
            }
            self.decay = decay;
        }
        let damping = parameters.damping().clamp(0.0, 1.0) * 0.9;
        for (index, (left, right)) in left.iter_mut().zip(right).enumerate() {
            let sample = clean(
                input
                    .and_then(|input| input.get(index))
                    .copied()
                    .unwrap_or(0.0),
            ) * self.send.next_value();
            self.high_pass =
                clean(self.high_pass_coefficient * (self.high_pass + sample - self.previous_input));
            self.previous_input = sample;
            let send = self.high_pass * 0.125;
            let mut wet_left: f32 = self
                .left
                .iter_mut()
                .map(|delay| delay.comb(send, damping))
                .sum();
            let mut wet_right: f32 = self
                .right
                .iter_mut()
                .map(|delay| delay.comb(send, damping))
                .sum();
            for delay in &mut self.left_diffusion {
                wet_left = delay.diffuse(wet_left);
            }
            for delay in &mut self.right_diffusion {
                wet_right = delay.diffuse(wet_right);
            }
            let gain = self.gain.next_value();
            super::level::sum_wet_return(
                left,
                right,
                [wet_left * gain, wet_right * gain],
                &mut peaks,
            );
        }
    }
}

fn clean(sample: f32) -> f32 {
    if sample.is_finite() && sample.abs() > 1.0e-20 {
        sample
    } else {
        0.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::state::ReverbSnapshot;

    #[test]
    fn disabled_reverb_does_not_change_the_dry_mix() {
        let mut reverb = Reverb::new(48_000);
        let params = ReverbParameters::new();
        let input = vec![0.25; 4096];
        let mut left = vec![0.125; 4096];
        let mut right = vec![-0.25; 4096];
        reverb.add_return(Some(&input), &mut left, &mut right, &params);
        assert!(left.iter().all(|sample| *sample == 0.125));
        assert!(right.iter().all(|sample| *sample == -0.25));
    }

    #[test]
    fn impulse_produces_a_finite_stereo_tail_that_decays() {
        let mut reverb = Reverb::new(48_000);
        let params = ReverbParameters::new();
        params.apply(&ReverbSnapshot {
            enabled: true,
            decay_seconds: 0.5,
            return_gain_db: 0.0,
            ..Default::default()
        });
        let mut input = vec![0.0; 256];
        let mut left = vec![0.0; 256];
        let mut right = vec![0.0; 256];
        for _ in 0..4 {
            reverb.add_return(Some(&input), &mut left, &mut right, &params);
        }
        input[0] = 1.0;
        let mut early_energy = 0.0;
        let mut late_energy = 0.0;
        let mut difference = 0.0;
        for block in 0..600 {
            left.fill(0.0);
            right.fill(0.0);
            reverb.add_return(Some(&input), &mut left, &mut right, &params);
            input.fill(0.0);
            for (left, right) in left.iter().zip(&right) {
                assert!(left.is_finite() && right.is_finite());
                if block < 100 {
                    early_energy += left * left + right * right;
                }
                if block > 500 {
                    late_energy += left * left + right * right;
                }
                difference += (left - right).abs();
            }
        }
        assert!(early_energy > 0.001);
        assert!(difference > 0.1);
        assert!(late_energy < early_energy * 0.0001);
    }

    #[test]
    fn reset_removes_the_previous_tail_without_reallocating_or_losing_decay() {
        let mut reverb = Reverb::new(48_000);
        let params = ReverbParameters::new();
        params.apply(&ReverbSnapshot {
            enabled: true,
            decay_seconds: 2.0,
            return_gain_db: 0.0,
            ..Default::default()
        });
        let pointers: Vec<_> = reverb
            .left
            .iter()
            .chain(&reverb.right)
            .chain(&reverb.left_diffusion)
            .chain(&reverb.right_diffusion)
            .map(|delay| delay.samples.as_ptr())
            .collect();
        let mut input = [0.0; 256];
        let mut left = [0.0; 256];
        let mut right = [0.0; 256];
        for _ in 0..4 {
            reverb.add_return(Some(&input), &mut left, &mut right, &params);
        }
        input[0] = 1.0;
        reverb.add_return(Some(&input), &mut left, &mut right, &params);
        reverb.reset();
        input.fill(0.0);
        for _ in 0..100 {
            left.fill(0.0);
            right.fill(0.0);
            reverb.add_return(Some(&input), &mut left, &mut right, &params);
            assert!(left.iter().chain(&right).all(|sample| *sample == 0.0));
        }
        let after: Vec<_> = reverb
            .left
            .iter()
            .chain(&reverb.right)
            .chain(&reverb.left_diffusion)
            .chain(&reverb.right_diffusion)
            .map(|delay| delay.samples.as_ptr())
            .collect();
        assert_eq!(pointers, after);
        assert!(reverb.left.iter().all(|delay| delay.feedback > 0.0));
        input[0] = 1.0;
        let mut energy = 0.0;
        for _ in 0..100 {
            left.fill(0.0);
            right.fill(0.0);
            reverb.add_return(Some(&input), &mut left, &mut right, &params);
            input.fill(0.0);
            energy += left
                .iter()
                .chain(&right)
                .map(|sample| sample * sample)
                .sum::<f32>();
        }
        assert!(energy > 0.001);
    }

    #[test]
    fn processing_keeps_every_delay_allocation() {
        let mut reverb = Reverb::new(48_000);
        let params = ReverbParameters::new();
        params.apply(&ReverbSnapshot {
            enabled: true,
            ..Default::default()
        });
        let pointers: Vec<_> = reverb
            .left
            .iter()
            .chain(&reverb.right)
            .chain(&reverb.left_diffusion)
            .chain(&reverb.right_diffusion)
            .map(|delay| delay.samples.as_ptr())
            .collect();
        let mut left = [0.0; 256];
        let mut right = [0.0; 256];
        for _ in 0..100 {
            reverb.add_return(Some(&[0.1; 256]), &mut left, &mut right, &params);
        }
        let after: Vec<_> = reverb
            .left
            .iter()
            .chain(&reverb.right)
            .chain(&reverb.left_diffusion)
            .chain(&reverb.right_diffusion)
            .map(|delay| delay.samples.as_ptr())
            .collect();
        assert_eq!(pointers, after);
    }
}
