use std::sync::{
    atomic::{AtomicU64, Ordering},
    Arc,
};
use std::time::{Duration, Instant};

pub(super) const POLL_INTERVAL: Duration = Duration::from_millis(100);
pub(super) const STALL_TIMEOUT: Duration = Duration::from_secs(3);
const MAX_OBSERVATION_GAP: Duration = Duration::from_millis(500);

/// Each opened stream owns its counter. An old callback cannot keep a
/// replacement alive, even when reopening the exact same interface.
pub(super) struct StreamWatch<F> {
    pub(super) device_id: String,
    pub(super) generation: u64,
    pub(super) completed_frames: Arc<AtomicU64>,
    pub(super) last_frames: u64,
    pub(super) last_poll: Instant,
    without_frames: Duration,
    pub(super) format: F,
    pub(super) retry_attempt: u32,
}

impl<F> StreamWatch<F> {
    pub(super) fn new(
        device_id: &str,
        generation: u64,
        completed_frames: Arc<AtomicU64>,
        format: F,
    ) -> Self {
        Self {
            device_id: device_id.to_owned(),
            generation,
            completed_frames,
            last_frames: 0,
            last_poll: Instant::now(),
            without_frames: Duration::ZERO,
            format,
            retry_attempt: 0,
        }
    }

    pub(super) fn stalled(&mut self, now: Instant) -> bool {
        let elapsed = now.saturating_duration_since(self.last_poll);
        self.last_poll = now;
        let frames = self.completed_frames.load(Ordering::Relaxed);
        // A suspended or starved manager did not observe a stall. Start a
        // fresh window after such gaps, including a Mac waking from sleep.
        if frames != self.last_frames || elapsed > MAX_OBSERVATION_GAP {
            self.last_frames = frames;
            self.without_frames = Duration::ZERO;
            return false;
        }
        self.without_frames += elapsed;
        self.without_frames >= STALL_TIMEOUT
    }

    pub(super) fn next_attempt(&self, rate: u32) -> u32 {
        // A driver may accept play() repeatedly but never deliver audio.
        // Keep the backoff until the stream actually delivers a second.
        if self.completed_frames.load(Ordering::Relaxed) >= u64::from(rate) {
            1
        } else {
            self.retry_attempt.saturating_add(1)
        }
    }
}
