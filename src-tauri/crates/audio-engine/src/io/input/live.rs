//! The Program callback clocks the mix. Until it claims a live tap, device
//! callbacks may record raw input but must neither fill nor overflow this FIFO.
//! Playback uses a separate tap because read-ahead while paused is intentional.
use super::{input_tap, InputFormat, InputSink, InputSource};
use crate::io::{LiveBufferLimits, LiveBufferSizer};
use ringbuf::traits::Consumer;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, AtomicUsize, Ordering};
use std::sync::Arc;

const RENDERING: u8 = 1;
const WRITING: u8 = 2;

/// Shared by successive hardware inputs. Totals survive device changes.
#[derive(Default)]
pub struct LiveInputMetrics {
    trimmed_frames: AtomicU64,
    underruns: AtomicU64,
    buffered_frames: AtomicUsize,
    target_frames: AtomicUsize,
    primed: AtomicBool,
}

#[derive(Debug, Default, PartialEq, Eq)]
pub struct LiveInputSnapshot {
    pub trimmed_frames: u64,
    pub underruns: u64,
    pub buffered_frames: usize,
    pub target_frames: usize,
    pub primed: bool,
}

impl LiveInputMetrics {
    pub fn snapshot(&self) -> LiveInputSnapshot {
        LiveInputSnapshot {
            trimmed_frames: self.trimmed_frames.load(Ordering::Relaxed),
            underruns: self.underruns.load(Ordering::Relaxed),
            buffered_frames: self.buffered_frames.load(Ordering::Relaxed),
            target_frames: self.target_frames.load(Ordering::Relaxed),
            primed: self.primed.load(Ordering::Relaxed),
        }
    }

    fn publish(&self, frames: usize, target: usize, primed: bool) {
        self.buffered_frames.store(frames, Ordering::Relaxed);
        self.target_frames.store(target, Ordering::Relaxed);
        self.primed.store(primed, Ordering::Relaxed);
    }
}

pub(super) struct LiveQueue {
    state: AtomicU8,
    packet_frames: AtomicUsize,
    capacity: usize,
    metrics: Arc<LiveInputMetrics>,
}

pub struct LiveInputSink {
    sink: InputSink,
    queue: Arc<LiveQueue>,
}

pub struct InputBatch<'a>(&'a mut LiveInputSink);

pub fn live_input_tap(
    format: InputFormat,
    capacity: usize,
    metrics: Arc<LiveInputMetrics>,
) -> (LiveInputSink, InputSource) {
    let (sink, mut source) = input_tap(format, capacity);
    let queue = Arc::new(LiveQueue {
        state: AtomicU8::new(0),
        packet_frames: AtomicUsize::new(0),
        capacity: capacity.max(1),
        metrics,
    });
    source.live = Some(queue.clone());
    (LiveInputSink { sink, queue }, source)
}

impl LiveInputSink {
    pub fn input_channels(&self) -> usize {
        self.sink.input_channels()
    }

    /// Exactly one claim per device callback, with no lock or retry. If the
    /// engine is stopped the recorder can still take the unmodified frames.
    pub fn begin_batch(&mut self, frames: usize) -> Option<InputBatch<'_>> {
        self.queue
            .state
            .compare_exchange(
                RENDERING,
                RENDERING | WRITING,
                Ordering::Acquire,
                Ordering::Relaxed,
            )
            .ok()?;
        // Preserve a long packet even if a shorter one arrives before
        // the engine next measures the queue.
        self.queue
            .packet_frames
            .fetch_max(frames, Ordering::Relaxed);
        Some(InputBatch(self))
    }
}

impl InputBatch<'_> {
    pub fn push_frame(&mut self, frame: &[f32]) -> bool {
        self.0.sink.push_frame(frame)
    }
}

impl Drop for InputBatch<'_> {
    fn drop(&mut self) {
        // Preserve the stop request if Program disarmed during this batch.
        self.0.queue.state.fetch_and(!WRITING, Ordering::Release);
    }
}

impl InputSource {
    /// The sole consumer either arms a clean queue or defers to a later
    /// render block if the previous producer is still publishing its tail.
    pub fn resume_live(&mut self) -> bool {
        let Some(queue) = &self.live else {
            return false;
        };
        match queue.state.load(Ordering::Acquire) {
            0 => {
                self.consumer.clear();
                queue.packet_frames.store(0, Ordering::Relaxed);
                // Only the consumer can set RENDERING. A producer cannot
                // acquire the queue between the state check and this store.
                queue.state.store(RENDERING, Ordering::Release);
                true
            }
            WRITING => false,
            _ => true,
        }
    }

    pub(crate) fn suspend_live(&mut self) -> bool {
        let Some(queue) = &self.live else {
            return false;
        };
        queue.state.fetch_and(!RENDERING, Ordering::AcqRel);
        queue.metrics.publish(0, 0, false);
        true
    }

    pub(crate) fn live_limits(
        &mut self,
        sizer: &mut LiveBufferSizer,
        output_period: usize,
        elapsed: usize,
    ) -> Option<(LiveBufferLimits, usize)> {
        let active = self.resume_live();
        let queue = self.live.as_ref()?;
        // Sample depth before taking the producer's peak. A callback that
        // starts later must not trigger a prime or trim at the old width.
        // A writer still retiring from the previous session is invisible.
        let (buffered, input_period) = if active {
            let depth = self.buffered_frames();
            (depth, queue.packet_frames.swap(0, Ordering::Relaxed))
        } else {
            (0, 0)
        };
        let period = output_period.max(input_period);
        let limits = sizer.observe(period, elapsed, queue.capacity, buffered);
        Some((limits, buffered))
    }

    pub(crate) fn trim_live_backlog(&mut self, limits: LiveBufferLimits, buffered: usize) -> bool {
        let Some(queue) = &self.live else {
            return false;
        };
        if buffered < limits.high {
            return false;
        }
        let width = self.frame_width();
        let skipped = self.consumer.skip((buffered - limits.target) * width) / width;
        queue
            .metrics
            .trimmed_frames
            .fetch_add(skipped as u64, Ordering::Relaxed);
        true
    }

    pub(crate) fn report_live_queue(&self, target: usize, primed: bool) {
        if let Some(queue) = &self.live {
            queue
                .metrics
                .publish(self.buffered_frames(), target, primed);
        }
    }

    pub(crate) fn report_live_underrun(&self) {
        if let Some(queue) = &self.live {
            queue.metrics.underruns.fetch_add(1, Ordering::Relaxed);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_new_burst_between_sizing_and_trimming_is_held_for_the_next_block() {
        let (mut sink, mut source) = live_input_tap(
            InputFormat {
                channels: 1,
                sample_rate: 48_000,
            },
            crate::io::live_buffer_capacity(48_000),
            Default::default(),
        );
        let mut sizing = LiveBufferSizer::new(1_024, 48_000);
        let (limits, buffered) = source.live_limits(&mut sizing, 256, 256).unwrap();
        let mut batch = sink.begin_batch(4_096).unwrap();
        for _ in 0..4_096 {
            assert!(batch.push_frame(&[0.5]));
        }
        drop(batch);
        assert_eq!(buffered, 0);
        assert!(!source.trim_live_backlog(limits, buffered));
        let (limits, buffered) = source.live_limits(&mut sizing, 256, 256).unwrap();
        assert_eq!(buffered, 4_096);
        assert_eq!(limits.target, 8_192);
    }

    #[test]
    fn unarmed_capture_skips_the_mix_and_restart_drops_an_in_flight_old_batch() {
        let metrics = Arc::new(LiveInputMetrics::default());
        let (mut sink, mut source) = live_input_tap(
            InputFormat {
                channels: 2,
                sample_rate: 48_000,
            },
            1_024,
            metrics.clone(),
        );
        for _ in 0..4_000 {
            assert!(sink.begin_batch(256).is_none());
        }
        assert_eq!(source.buffered_frames(), 0);
        assert!(source.resume_live());
        let mut batch = sink.begin_batch(2).expect("active tap");
        assert!(batch.push_frame(&[0.8, -0.8]));
        assert!(source.suspend_live());
        assert!(!source.resume_live());
        assert!(batch.push_frame(&[-0.2, 0.2]));
        drop(batch);
        assert!(sink.begin_batch(256).is_none());
        assert!(source.resume_live());
        assert_eq!(source.buffered_frames(), 0);
        assert!(sink.begin_batch(1).unwrap().push_frame(&[0.3, -0.3]));
        let mut frame = [0.0; 2];
        assert!(source.pop_frame(&mut frame));
        assert_eq!(frame, [0.3, -0.3]);
        assert_eq!(metrics.snapshot(), LiveInputSnapshot::default());
    }
}
