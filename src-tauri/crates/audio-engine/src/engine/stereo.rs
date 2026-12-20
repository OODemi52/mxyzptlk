//! Shared channel and bus routing. A quiet Solo path has no sample loop.
//! Any moving control still uses the full sample-by-sample ramp.
use super::{GAIN_SMOOTH_MS, SWITCH_SMOOTH_MS};
use crate::dsp::smoothing::Smoother;
use crate::mixing::pan::apply_pan;

pub(super) struct StereoRouting {
    left: Smoother,
    right: Smoother,
    route: Smoother,
    solo: Smoother,
    solo_active: bool,
    solo_gains: Vec<f32>,
}

impl StereoRouting {
    pub(super) fn new(rate: u32, block: usize) -> Self {
        let (left, right) = apply_pan(0.0);
        Self {
            left: Smoother::new(left, rate, GAIN_SMOOTH_MS),
            right: Smoother::new(right, rate, GAIN_SMOOTH_MS),
            route: Smoother::new(1.0, rate, SWITCH_SMOOTH_MS),
            solo: Smoother::new(0.0, rate, SWITCH_SMOOTH_MS),
            solo_active: false,
            solo_gains: vec![0.0; block],
        }
    }

    pub(super) fn mix_pfl(
        &mut self,
        solo: bool,
        input: &[f32],
        left: &mut [f32],
        right: &mut [f32],
    ) {
        self.solo.set_target(if solo { 1.0 } else { 0.0 });
        // Remember whether this block includes any part of the closing fade.
        // Both PFL and AFL must consume the same envelope, exactly once.
        self.solo_active = solo || !self.solo.is_settled();
        if !self.solo_active {
            return;
        }
        self.solo.fill(&mut self.solo_gains);
        for (index, sample) in input.iter().enumerate() {
            let value = sample * self.solo_gains[index] * std::f32::consts::FRAC_1_SQRT_2;
            left[index] += value;
            right[index] += value;
        }
    }

    pub(super) fn mix_output(
        &mut self,
        input: &[f32],
        pan: f32,
        to_master: bool,
        [left, right]: [&mut [f32]; 2],
        [afl_left, afl_right]: [&mut [f32]; 2],
    ) {
        let (target_left, target_right) = apply_pan(pan);
        self.left.set_target(target_left);
        self.right.set_target(target_right);
        self.route.set_target(if to_master { 1.0 } else { 0.0 });

        if !self.solo_active
            && self.route.is_settled()
            && self.left.is_settled()
            && self.right.is_settled()
        {
            if to_master {
                let (pan_left, pan_right) = (self.left.current(), self.right.current());
                for ((l, r), sample) in left.iter_mut().zip(right).zip(input) {
                    *l += sample * pan_left;
                    *r += sample * pan_right;
                }
            }
            return;
        }

        for (i, sample) in input.iter().enumerate() {
            let pan_left = self.left.next_value();
            let pan_right = self.right.next_value();
            let gain = self.route.next_value();
            if gain > 0.0 {
                left[i] += sample * pan_left * gain;
                right[i] += sample * pan_right * gain;
            }
            if self.solo_active {
                let solo = self.solo_gains[i];
                afl_left[i] += sample * pan_left * solo;
                afl_right[i] += sample * pan_right * solo;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settled_and_moving_paths_match_sample_by_sample_routing_including_closing_solo() {
        const BLOCK: usize = 64;
        let mut actual = StereoRouting::new(48_000, BLOCK);
        let mut reference = StereoRouting::new(48_000, BLOCK);
        let input: [f32; BLOCK] = std::array::from_fn(|i| ((i as f32) * 0.23).sin());
        for block in 0..80 {
            let pan = match block {
                0..=5 => 0.0,
                6..=8 => -0.8,
                9..=30 => 1.0,
                _ => -0.25,
            };
            let solo = matches!(block, 3..=8 | 11..=19 | 35..=46);
            let route = !matches!(block, 17..=32 | 60..=70);
            let [mut l, mut r, mut pl, mut pr, mut al, mut ar] = [[0.1; BLOCK]; 6];
            actual.mix_pfl(solo, &input, &mut pl, &mut pr);
            actual.mix_output(&input, pan, route, [&mut l, &mut r], [&mut al, &mut ar]);

            let (left, right) = apply_pan(pan);
            reference.left.set_target(left);
            reference.right.set_target(right);
            reference.solo.set_target(if solo { 1.0 } else { 0.0 });
            reference.route.set_target(if route { 1.0 } else { 0.0 });
            for (i, value) in input.iter().enumerate() {
                let left = reference.left.next_value();
                let right = reference.right.next_value();
                let solo = reference.solo.next_value();
                let route = reference.route.next_value();
                assert_eq!(l[i], 0.1 + value * left * route);
                assert_eq!(r[i], 0.1 + value * right * route);
                assert_eq!(al[i], 0.1 + value * left * solo);
                assert_eq!(ar[i], 0.1 + value * right * solo);
                assert_eq!(pl[i], 0.1 + value * solo * std::f32::consts::FRAC_1_SQRT_2);
                assert_eq!(pl[i], pr[i]);
            }
        }
    }
}
