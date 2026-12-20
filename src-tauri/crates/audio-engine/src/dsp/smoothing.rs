/// A short linear ramp for controls that can change while audio is running.
///
/// The target may be updated at any time. A new target starts from the current
/// value, so control changes remain continuous even during an existing ramp.
pub struct Smoother {
    current: f32,
    target: f32,
    step: f32,
    remaining: usize,
    ramp_samples: usize,
}

impl Smoother {
    pub fn new(initial: f32, sample_rate: u32, time_ms: f32) -> Self {
        let ramp_samples = ((sample_rate.max(1) as f32 * time_ms.max(0.0)) / 1000.0)
            .round()
            .max(1.0) as usize;

        let initial = finite_or(initial, 0.0);
        Self {
            current: initial,
            target: initial,
            step: 0.0,
            remaining: 0,
            ramp_samples,
        }
    }

    pub fn set_target(&mut self, target: f32) {
        let target = finite_or(target, self.target);
        if target.to_bits() == self.target.to_bits() {
            return;
        }

        self.restart_ramp(target);
    }

    /// Start a full-duration ramp, even when the target is unchanged.
    ///
    /// Related gains in a crossfade use this together so their ramps finish
    /// at the same sample when a new change interrupts an existing crossfade.
    pub fn restart_ramp(&mut self, target: f32) {
        let target = finite_or(target, self.target);
        self.target = target;
        if self.current == self.target {
            self.remaining = 0;
            self.step = 0.0;
        } else {
            self.remaining = self.ramp_samples;
            self.step = (self.target - self.current) / self.remaining as f32;
        }
    }

    pub fn next_value(&mut self) -> f32 {
        if self.remaining == 0 {
            return self.current;
        }

        self.current += self.step;
        self.remaining -= 1;
        if self.remaining == 0 {
            self.current = self.target;
        }
        self.current
    }

    pub fn fill(&mut self, output: &mut [f32]) {
        for value in output {
            *value = self.next_value();
        }
    }

    pub fn is_settled(&self) -> bool {
        self.remaining == 0
    }

    /// The value produced by the most recent sample, or the initial value.
    pub fn current(&self) -> f32 {
        self.current
    }
}

fn finite_or(value: f32, fallback: f32) -> f32 {
    if value.is_finite() {
        value
    } else {
        fallback
    }
}

/// Linear wet/dry blend with exact endpoints for bypassed audio.
pub(crate) fn crossfade(dry: f32, wet: f32, amount: f32) -> f32 {
    if amount <= 0.0 {
        dry
    } else if amount >= 1.0 {
        wet
    } else {
        dry + (wet - dry) * amount
    }
}

#[cfg(test)]
mod tests {
    use super::Smoother;

    #[test]
    fn target_changes_are_continuous() {
        let mut smoother = Smoother::new(0.0, 1_000, 10.0);
        smoother.set_target(1.0);

        let values: Vec<f32> = (0..10).map(|_| smoother.next_value()).collect();
        assert!((values[0] - 0.1).abs() < 0.000_1);
        assert!((values[9] - 1.0).abs() < 0.000_1);
        assert!(values.windows(2).all(|pair| pair[1] >= pair[0]));
    }

    #[test]
    fn a_new_target_starts_at_the_current_value() {
        let mut smoother = Smoother::new(0.0, 1_000, 10.0);
        smoother.set_target(1.0);
        for _ in 0..5 {
            smoother.next_value();
        }
        assert!((smoother.current() - 0.5).abs() < 0.000_1);

        smoother.set_target(0.0);
        let first = smoother.next_value();
        assert!((first - 0.45).abs() < 0.000_1);
    }
}
