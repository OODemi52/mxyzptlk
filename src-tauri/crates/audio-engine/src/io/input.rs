/// In this file we deal with the sink and source for the input, basically establishing a bridge
/// for the input audio to pass through.
///
/// We will receive a stream of audio as input via the sink, then expose the samples via the source
/// for our engine to process the samples one frame at a time via a ring buffer.
///
/// Input tap allocates a ring buffer based on the computed total possible number of samples per frame.
///
use ringbuf::traits::{Consumer, Observer, Producer, Split};
use ringbuf::{HeapCons, HeapProd, HeapRb};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;

mod live;
pub use live::{live_input_tap, LiveInputMetrics, LiveInputSink, LiveInputSnapshot};

#[derive(Clone, Copy, Debug)]
pub struct InputFormat {
    pub sample_rate: u32,
    pub channels: usize,
}

pub struct InputSource {
    consumer: HeapCons<f32>,
    pub format: InputFormat,
    playback: Option<Arc<PlaybackClock>>,
    live: Option<Arc<live::LiveQueue>>,
}

/// Transport controls and source-frame counters shared with the file reader.
///
/// Playback starts paused and monitor-only. These atomics never wait for a
/// lock or allocate on the audio callback. The engine observes transport
/// changes at its normal processing boundaries.
#[derive(Default)]
pub struct PlaybackClock {
    playing: AtomicBool,
    program_enabled: AtomicBool,
    finished: AtomicBool,
    consumed_frames: AtomicU64,
    underflow_frames: AtomicU64,
}

impl PlaybackClock {
    pub fn set_playing(&self, playing: bool) {
        self.playing.store(playing, Ordering::Release);
    }

    pub fn playing(&self) -> bool {
        self.playing.load(Ordering::Acquire)
    }

    pub fn set_program_enabled(&self, enabled: bool) {
        self.program_enabled.store(enabled, Ordering::Release);
    }

    pub fn program_enabled(&self) -> bool {
        self.program_enabled.load(Ordering::Acquire)
    }

    /// Mark the source's end after the final frame has been queued. Known EOF
    /// is not a disk underflow. This does not pause playback: queued samples
    /// and the rate converter's tail must still be allowed to drain.
    /// Seeking or restarting uses a new playback tap and clock.
    pub fn finish(&self) {
        self.finished.store(true, Ordering::Release);
    }

    /// Source frames successfully dequeued. Equal-rate playback consumes
    /// exactly one per rendered frame; rate conversion includes lookahead.
    pub fn consumed_frames(&self) -> u64 {
        self.consumed_frames.load(Ordering::Acquire)
    }

    /// Failed source-frame reads while playing. Pausing never adds underflows.
    pub fn underflow_frames(&self) -> u64 {
        self.underflow_frames.load(Ordering::Acquire)
    }
}

pub enum InputSwap {
    Set { swap_id: u64, source: InputSource },
    Clear { swap_id: u64 },
}

pub struct InputSink {
    producer: HeapProd<f32>,
    pub format: InputFormat,
}

impl InputSource {
    pub fn pop_frame(&mut self, output: &mut [f32]) -> bool {
        let frame_width = self.frame_width();
        if output.len() != frame_width {
            return false;
        }
        if !self.playing() {
            return false;
        }
        if self.consumer.occupied_len() < frame_width {
            if let Some(playback) = &self.playback {
                if !playback.finished.load(Ordering::Acquire) {
                    playback.underflow_frames.fetch_add(1, Ordering::Relaxed);
                }
            }
            return false;
        }

        let consumed = self.consumer.pop_slice(output) == frame_width;
        if consumed {
            if let Some(playback) = &self.playback {
                playback.consumed_frames.fetch_add(1, Ordering::Release);
            }
        }
        consumed
    }

    pub fn input_channels(&self) -> usize {
        self.frame_width()
    }

    pub fn buffered_frames(&self) -> usize {
        self.consumer.occupied_len() / self.frame_width()
    }

    pub(crate) fn is_playback(&self) -> bool {
        self.playback.is_some()
    }

    pub(crate) fn playing(&self) -> bool {
        self.playback.as_ref().is_none_or(|clock| clock.playing())
    }

    pub(crate) fn program_enabled(&self) -> bool {
        self.playback
            .as_ref()
            .is_none_or(|clock| clock.program_enabled())
    }

    fn frame_width(&self) -> usize {
        self.format.channels.max(1)
    }
}

impl InputSink {
    pub fn push_frame(&mut self, frame: &[f32]) -> bool {
        let frame_width = self.frame_width();
        if frame.len() != frame_width {
            return false;
        }
        if self.producer.vacant_len() < frame_width {
            return false;
        }

        self.producer.push_slice(frame) == frame_width
    }

    pub fn input_channels(&self) -> usize {
        self.frame_width()
    }

    fn frame_width(&self) -> usize {
        self.format.channels.max(1)
    }
}

pub fn input_tap(format: InputFormat, frame_capacity: usize) -> (InputSink, InputSource) {
    let frame_capacity = frame_capacity.max(1);

    let total_sample_capacity = frame_capacity * format.channels.max(1);

    let ring_buffer = HeapRb::<f32>::new(total_sample_capacity);

    let (producer, consumer) = ring_buffer.split();

    (
        InputSink { producer, format },
        InputSource {
            consumer,
            format,
            playback: None,
            live: None,
        },
    )
}

/// A bounded file-input queue driven by the engine clock, not the disk-reader
/// queue depth. Fill it before setting the returned clock to playing.
pub fn playback_tap(
    format: InputFormat,
    frame_capacity: usize,
) -> (InputSink, InputSource, Arc<PlaybackClock>) {
    let (sink, mut source) = input_tap(format, frame_capacity);
    let clock = Arc::new(PlaybackClock::default());
    source.playback = Some(clock.clone());
    (sink, source, clock)
}

#[cfg(test)]
mod tests {
    use super::{input_tap, playback_tap, InputFormat};

    #[test]
    fn frame_round_trip_preserves_order() {
        let format = InputFormat {
            sample_rate: 48_000,
            channels: 4,
        };
        let (mut sink, mut source) = input_tap(format, 2);

        assert!(sink.push_frame(&[1.0, 2.0, 3.0, 4.0]));

        let mut frame = [0.0; 4];
        assert!(source.pop_frame(&mut frame));
        assert_eq!(frame, [1.0, 2.0, 3.0, 4.0]);
    }

    #[test]
    fn overflow_drops_whole_new_frame() {
        let format = InputFormat {
            sample_rate: 48_000,
            channels: 2,
        };
        let (mut sink, mut source) = input_tap(format, 1);

        assert!(sink.push_frame(&[1.0, 2.0]));
        assert!(!sink.push_frame(&[3.0, 4.0]));

        let mut frame = [0.0; 2];
        assert!(source.pop_frame(&mut frame));
        assert_eq!(frame, [1.0, 2.0]);
        assert!(!source.pop_frame(&mut frame));
    }

    #[test]
    fn pop_frame_requires_full_frame_and_preserves_buffer() {
        let format = InputFormat {
            sample_rate: 48_000,
            channels: 2,
        };
        let (mut sink, mut source) = input_tap(format, 2);
        assert!(sink.push_frame(&[0.5, -0.25]));

        let mut wrong = [0.0; 1];
        assert!(!source.pop_frame(&mut wrong));

        let mut frame = [0.0; 2];
        assert!(source.pop_frame(&mut frame));
        assert_eq!(frame, [0.5, -0.25]);
    }

    #[test]
    fn playback_starts_paused_and_monitor_only() {
        let (mut sink, mut source, clock) = playback_tap(
            InputFormat {
                sample_rate: 48_000,
                channels: 2,
            },
            2,
        );
        assert!(sink.push_frame(&[0.5, -0.25]));
        assert!(!clock.playing());
        assert!(!clock.program_enabled());
        assert!(!source.pop_frame(&mut [0.0; 2]));
        assert_eq!(source.buffered_frames(), 1);
        assert_eq!(clock.consumed_frames(), 0);
        assert_eq!(clock.underflow_frames(), 0);

        clock.set_playing(true);
        let mut frame = [0.0; 2];
        assert!(source.pop_frame(&mut frame));
        assert_eq!(frame, [0.5, -0.25]);
        assert_eq!(clock.consumed_frames(), 1);
        assert_eq!(clock.underflow_frames(), 0);
        assert!(!source.pop_frame(&mut frame));
        assert_eq!(clock.underflow_frames(), 1);

        clock.set_playing(false);
        assert!(!source.pop_frame(&mut frame));
        assert_eq!(clock.underflow_frames(), 1);
        clock.set_program_enabled(true);
        assert!(source.program_enabled());
    }

    #[test]
    fn known_eof_drains_queued_frames_without_reporting_underflows() {
        let (mut sink, mut source, clock) = playback_tap(
            InputFormat {
                sample_rate: 48_000,
                channels: 1,
            },
            4,
        );
        assert!(sink.push_frame(&[0.5]));
        assert!(sink.push_frame(&[0.25]));
        clock.set_playing(true);
        clock.finish();

        let mut frame = [0.0];
        assert!(source.pop_frame(&mut frame));
        assert_eq!(frame, [0.5]);
        assert!(source.pop_frame(&mut frame));
        assert_eq!(frame, [0.25]);
        assert!(!source.pop_frame(&mut frame));
        assert_eq!(clock.consumed_frames(), 2);
        assert_eq!(clock.underflow_frames(), 0);
        assert!(clock.playing());
    }
}
