//! Shared FIFO sizing for independently clocked input and monitor devices.
//! All depths and periods use the queue's sample rate. Elapsed time uses
//! the consumer clock, so the audio callback never has to read a timer.

/// Two callback periods of reserve, plus room for another producer burst
/// and drift. A 4,096-frame callback must still leave space for FIR lookahead.
/// This is storage only. Small callbacks keep their normal latency.
pub fn live_buffer_capacity(sample_rate: u32) -> usize {
    (sample_rate as usize / 4).next_power_of_two().max(16_384)
}

#[derive(Clone, Copy)]
pub struct LiveBufferLimits {
    pub target: usize,
    /// First depth considered a backlog. Leave room to finish the burst
    /// that crossed this threshold.
    pub high: usize,
}

pub struct LiveBufferSizer {
    nominal: usize,
    window: usize,
    elapsed: usize,
    previous: usize,
    current: usize,
    high: usize,
}

impl LiveBufferSizer {
    pub fn new(nominal: usize, consumer_rate: u32) -> Self {
        Self {
            nominal,
            window: (consumer_rate as usize / 4).max(1),
            elapsed: 0,
            previous: 0,
            current: 0,
            high: 0,
        }
    }

    pub fn reset(&mut self) {
        self.elapsed = 0;
        self.previous = 0;
        self.current = 0;
        self.high = 0;
    }

    pub fn observe(
        &mut self,
        period: usize,
        elapsed: usize,
        capacity: usize,
        buffered: usize,
    ) -> LiveBufferLimits {
        // A short callback between two long ones must not prime a queue
        // that cannot cover the next burst. Two adjacent quarter-second
        // windows give a bounded hold without storing a callback history.
        self.current = self.current.max(period);
        let peak = self.current.max(self.previous);
        self.elapsed = self.elapsed.saturating_add(elapsed);
        if self.elapsed >= self.window {
            self.elapsed = 0;
            self.previous = self.current;
            self.current = 0;
        }
        let target = self
            .nominal
            .max(peak.saturating_mul(2))
            .min(capacity / 2)
            .max(1);

        // When the reserve shrinks, let drift correction drain the extra
        // audio. Follow the falling backlog with one target of headroom
        // instead of cutting out part of the live mix at the transition.
        // Independent periods can overshoot the prime depth by a producer
        // burst and a consumer burst. At the largest supported reserve,
        // leave another half-period past the first one before trimming.
        self.high = self
            .high
            .min(buffered.saturating_add(target))
            .max(target.saturating_mul(3))
            .min(capacity.saturating_mul(7) / 8)
            .max(target + 1);
        LiveBufferLimits {
            target,
            high: self.high,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn burst_reserve_expires_and_the_backlog_threshold_follows_the_drain() {
        let mut sizer = LiveBufferSizer::new(1_024, 48_000);
        let capacity = live_buffer_capacity(48_000);
        let first = sizer.observe(4_096, 4_096, capacity, 0);
        assert_eq!(first.target, 8_192);
        for _ in 0..40 {
            assert_eq!(sizer.observe(256, 256, capacity, 8_192).target, 8_192);
        }
        for _ in 0..64 {
            sizer.observe(256, 256, capacity, 8_192);
        }
        let smaller = sizer.observe(256, 256, capacity, 8_192);
        assert_eq!(smaller.target, 1_024);
        assert_eq!(smaller.high, 9_216);
        assert_eq!(sizer.observe(256, 256, capacity, 3_840).high, 4_864);
        assert_eq!(sizer.observe(256, 256, capacity, 1_920).high, 3_072);
        assert_eq!(sizer.observe(256, 256, capacity, 8_192).high, 3_072);
        sizer.observe(4_096, 4_096, capacity, 8_192);
        sizer.reset();
        assert_eq!(sizer.observe(256, 256, capacity, 0).target, 1_024);
    }
}
