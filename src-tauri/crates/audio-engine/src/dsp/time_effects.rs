//! Parallel stereo returns. All delay storage is allocated at engine creation.
//! Only the wet signal is added here. The original channel carries the dry path.
use super::smoothing::Smoother;
use crate::state::{ChorusSnapshot, DelaySnapshot};

struct History {
    frames: Vec<[f32; 2]>,
    cursor: usize,
    valid: usize,
}
impl History {
    fn new(length: usize) -> Self {
        Self {
            frames: vec![[0.0; 2]; length + 2],
            cursor: 0,
            valid: 0,
        }
    }
    // Invalidating the ring is constant-time, including at a playback boundary.
    fn reset(&mut self) {
        self.valid = 0;
    }
    fn push(&mut self, value: [f32; 2]) {
        self.frames[self.cursor] = value;
        self.cursor = (self.cursor + 1) % self.frames.len();
        self.valid = (self.valid + 1).min(self.frames.len());
    }
    fn read(&self, delay: usize) -> [f32; 2] {
        if delay > self.valid {
            return [0.0; 2];
        }
        self.frames[(self.cursor + self.frames.len() - delay) % self.frames.len()]
    }
    fn interpolate(&self, frames: f32) -> f32 {
        let delay = frames.max(1.0);
        let whole = delay as usize;
        let a = self.read(whole)[0];
        a + (self.read(whole + 1)[0] - a) * (delay - whole as f32)
    }
}

fn clean(x: f32) -> f32 {
    if x.is_finite() && x.abs() > 1e-20 {
        x
    } else {
        0.0
    }
}

struct Return {
    history: History,
    gain: Smoother,
    width: Smoother,
    rate: u32,
}
impl Return {
    fn new(rate: u32, size: usize) -> Self {
        Self {
            history: History::new(size),
            rate,
            gain: Smoother::new(0.0, rate, 10.0),
            width: Smoother::new(0.0, rate, 10.0),
        }
    }
    fn start(&mut self, active: bool, gain_db: f32, width: f32) -> bool {
        self.width.set_target(width);
        self.gain.set_target(if active {
            10.0_f32.powf(gain_db / 20.0)
        } else {
            0.0
        });
        if !active && self.gain.is_settled() {
            self.history.reset();
            return false;
        }
        true
    }
    fn reset(&mut self) {
        self.history.reset();
        self.gain = Smoother::new(0.0, self.rate, 10.0);
    }
    fn mix(
        &mut self,
        [l, r]: [f32; 2],
        left: &mut f32,
        right: &mut f32,
        peaks: &mut Option<&mut [f32; 2]>,
    ) {
        let mid = (l + r) * 0.5;
        let side = (l - r) * 0.5 * self.width.next_value();
        let gain = self.gain.next_value();
        super::level::sum_wet_return(
            left,
            right,
            [(mid + side) * gain, (mid - side) * gain],
            peaks,
        );
    }
}

pub struct StereoDelay {
    output: Return,
    tap: usize,
    next_tap: usize,
    fade: Smoother,
    feedback: Smoother,
    filtered: [f32; 2],
    low_pass: f32,
}

impl StereoDelay {
    pub fn new(rate: u32) -> Self {
        Self {
            output: Return::new(rate, rate as usize),
            tap: 1,
            next_tap: 1,
            fade: Smoother::new(0.0, rate, 20.0),
            feedback: Smoother::new(0.0, rate, 10.0),
            filtered: [0.0; 2],
            low_pass: 1.0 - (-std::f32::consts::TAU * 5500.0 / rate.max(1) as f32).exp(),
        }
    }
    pub fn reset(&mut self) {
        self.output.reset();
        self.filtered = [0.0; 2];
    }
    pub fn add_return(
        &mut self,
        input: Option<&[f32]>,
        left: &mut [f32],
        right: &mut [f32],
        p: DelaySnapshot,
    ) {
        self.add_return_with_meter(input, left, right, p, None);
    }
    pub(crate) fn add_return_with_meter(
        &mut self,
        input: Option<&[f32]>,
        left: &mut [f32],
        right: &mut [f32],
        p: DelaySnapshot,
        mut peaks: Option<&mut [f32; 2]>,
    ) {
        let input = input.filter(|_| p.enabled);
        let active = input.is_some();
        if !self.output.start(active, p.return_gain_db, p.width) {
            self.filtered = [0.0; 2];
            return;
        }
        let rate = self.output.rate;
        let requested = ((p.time_ms * 0.001 * rate as f32).round() as usize).max(1);
        // Crossfade fixed read taps instead of sliding the read head through
        // live audio. Finish the current fade before taking another time edit.
        if self.output.history.valid == 0 {
            self.tap = requested;
            self.next_tap = requested;
        } else if self.tap == self.next_tap && self.tap != requested {
            self.next_tap = requested;
            self.fade = Smoother::new(0.0, rate, 20.0);
            self.fade.set_target(1.0);
        }
        self.feedback.set_target(p.feedback);
        for (i, (l, r)) in left.iter_mut().zip(right).enumerate() {
            let mut wet = self.output.history.read(self.tap);
            if self.tap != self.next_tap {
                let other = self.output.history.read(self.next_tap);
                let mix = self.fade.next_value();
                for (out, target) in wet.iter_mut().zip(other) {
                    *out += (target - *out) * mix;
                }
                if self.fade.is_settled() {
                    self.tap = self.next_tap;
                }
            }
            // Darken successive repeats and alternate them between speakers.
            for (filter, sample) in self.filtered.iter_mut().zip(wet) {
                *filter = clean(*filter + self.low_pass * (sample - *filter));
            }
            let send = input
                .and_then(|block| block.get(i))
                .map_or(0.0, |&sample| clean(sample));
            let fb = self.feedback.next_value();
            self.output.history.push([
                clean(send + fb * self.filtered[1]),
                clean(fb * self.filtered[0]),
            ]);
            self.output.mix(wet, l, r, &mut peaks);
        }
        if !active && self.output.gain.is_settled() {
            self.reset();
        }
    }
}

pub struct StereoChorus {
    output: Return,
    phase: f32,
    speed: Smoother,
    depth: Smoother,
}
impl StereoChorus {
    pub fn new(rate: u32) -> Self {
        Self {
            output: Return::new(rate, (rate as usize).div_ceil(40)),
            phase: 0.0,
            speed: Smoother::new(0.0, rate, 30.0),
            depth: Smoother::new(0.0, rate, 30.0),
        }
    }
    pub fn reset(&mut self) {
        self.output.reset();
        self.phase = 0.0;
    }
    pub fn add_return(
        &mut self,
        input: Option<&[f32]>,
        left: &mut [f32],
        right: &mut [f32],
        p: ChorusSnapshot,
    ) {
        self.add_return_with_meter(input, left, right, p, None);
    }
    pub(crate) fn add_return_with_meter(
        &mut self,
        input: Option<&[f32]>,
        left: &mut [f32],
        right: &mut [f32],
        p: ChorusSnapshot,
        mut peaks: Option<&mut [f32; 2]>,
    ) {
        let input = input.filter(|_| p.enabled);
        let active = input.is_some();
        if !self.output.start(active, p.return_gain_db, p.width) {
            return;
        }
        let frames_per_ms = self.output.rate.max(1) as f32 * 0.001;
        self.speed
            .set_target(p.rate_hz / self.output.rate.max(1) as f32);
        self.depth.set_target(p.depth_ms * frames_per_ms);
        for (i, (l, r)) in left.iter_mut().zip(right).enumerate() {
            let excursion = self.depth.next_value() * (self.phase * std::f32::consts::TAU).sin();
            self.phase = (self.phase + self.speed.next_value()).fract();
            let center = frames_per_ms * 16.0;
            let wet = [
                self.output.history.interpolate(center + excursion),
                self.output.history.interpolate(center - excursion),
            ];
            let send = input
                .and_then(|block| block.get(i))
                .map_or(0.0, |&sample| clean(sample));
            self.output.history.push([send, 0.0]);
            self.output.mix(wet, l, r, &mut peaks);
        }
        if !active && self.output.gain.is_settled() {
            self.reset();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ping_pong_impulse_and_reset_follow_the_sample_rate() {
        for rate in [44_100, 48_000, 96_000] {
            let mut delay = StereoDelay::new(rate);
            let p = DelaySnapshot {
                enabled: true,
                time_ms: 100.0,
                feedback: 0.5,
                width: 1.0,
                return_gain_db: 0.0,
                ..Default::default()
            };
            let tick = rate as usize / 10;
            let mut input = vec![0.0; 3 * tick];
            let mut l = input.clone();
            let mut r = input.clone();
            input[0] = 1.0;
            delay.add_return(Some(&input), &mut l, &mut r, p);
            assert!(l[..tick].iter().all(|&v| v == 0.0));
            assert_eq!(l[tick], 1.0);
            assert!(r[..2 * tick].iter().all(|&v| v == 0.0));
            assert!(r[2 * tick] > 0.1 && r[2 * tick] < 0.5);
            delay.reset();
            input.fill(0.0);
            l.fill(0.0);
            r.fill(0.0);
            delay.add_return(Some(&input), &mut l, &mut r, p);
            assert!(l.iter().chain(&r).all(|&v| v == 0.0));
        }
    }

    #[test]
    fn modulation_is_stereo_and_bypass_clears_both_histories() {
        let mut chorus = StereoChorus::new(48_000);
        let mut delay = StereoDelay::new(48_000);
        let cp = ChorusSnapshot {
            enabled: true,
            ..Default::default()
        };
        let dp = DelaySnapshot {
            enabled: true,
            ..Default::default()
        };
        let mut input: Vec<_> = (0..24000).map(|i| (i as f32 * 0.03).sin()).collect();
        let mut l = vec![0.0; input.len()];
        let mut r = l.clone();
        chorus.add_return(Some(&input), &mut l, &mut r, cp);
        assert!(l.iter().zip(&r).any(|(a, b)| (a - b).abs() > 0.01));
        delay.add_return(Some(&input), &mut l, &mut r, dp);
        delay.add_return(None, &mut l, &mut r, dp);
        chorus.add_return(None, &mut l, &mut r, cp);
        input.fill(0.0);
        l.fill(0.1);
        r.fill(-0.2);
        delay.add_return(Some(&input), &mut l, &mut r, dp);
        chorus.add_return(Some(&input), &mut l, &mut r, cp);
        assert!(l.iter().all(|&v| v == 0.1));
        assert!(r.iter().all(|&v| v == -0.2));
    }

    #[test]
    fn continuous_time_changes_are_bounded_and_do_not_reallocate() {
        let mut delay = StereoDelay::new(48_000);
        let mut chorus = StereoChorus::new(48_000);
        let original = (
            delay.output.history.frames.as_ptr(),
            chorus.output.history.frames.as_ptr(),
        );
        let mut input = [0.25; 256];
        input[42] = f32::NAN;
        for block in 0..500 {
            let mut l = [0.0; 256];
            let mut r = l;
            let time_ms = if block % 3 == 0 { 1000.0 } else { 50.0 };
            delay.add_return(
                Some(&input),
                &mut l,
                &mut r,
                DelaySnapshot {
                    enabled: true,
                    time_ms,
                    feedback: 0.65,
                    ..Default::default()
                },
            );
            chorus.add_return(
                Some(&input),
                &mut l,
                &mut r,
                ChorusSnapshot {
                    enabled: true,
                    depth_ms: 6.0,
                    rate_hz: 3.0,
                    ..Default::default()
                },
            );
            assert!(l.iter().chain(&r).all(|v| v.abs() < 1.0));
        }
        assert_eq!(
            original,
            (
                delay.output.history.frames.as_ptr(),
                chorus.output.history.frames.as_ptr()
            )
        );
    }
}
