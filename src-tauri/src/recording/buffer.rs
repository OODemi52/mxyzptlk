use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicU8, AtomicUsize, Ordering};

pub const MAX_CHANNELS: usize = 64;
pub const BUFFER_FRAMES: usize = 65_536;
pub const OVERFLOW: u8 = 1;
pub const FORMAT_CHANGED: u8 = 2;
pub const INPUT_LOST: u8 = 3;
pub const WRITE_FAILED: u8 = 4;

/// Single input producer, single disk consumer. All storage is allocated before
/// capture. The callback never waits for disk, acquires a mutex, or allocates.
pub struct RecordBuffer {
    samples: Vec<AtomicU32>,
    capacity: usize,
    write: AtomicUsize,
    read: AtomicUsize,
    active: AtomicBool,
    writing: AtomicBool,
    channels: AtomicUsize,
    sample_rate: AtomicU32,
    error: AtomicU8,
    pub written_frames: AtomicU64,
}

impl RecordBuffer {
    pub fn new(capacity: usize) -> Self {
        let capacity = capacity.max(1);
        Self {
            samples: (0..capacity * MAX_CHANNELS)
                .map(|_| AtomicU32::new(0))
                .collect(),
            capacity,
            write: AtomicUsize::new(0),
            read: AtomicUsize::new(0),
            active: AtomicBool::new(false),
            writing: AtomicBool::new(false),
            channels: AtomicUsize::new(0),
            sample_rate: AtomicU32::new(0),
            error: AtomicU8::new(0),
            written_frames: AtomicU64::new(0),
        }
    }

    /// Control thread only, after the preceding writer has joined.
    pub fn begin(&self, channels: usize, sample_rate: u32) {
        self.write.store(0, Ordering::Relaxed);
        self.read.store(0, Ordering::Relaxed);
        self.error.store(0, Ordering::Relaxed);
        self.written_frames.store(0, Ordering::Relaxed);
        self.channels.store(channels, Ordering::Relaxed);
        self.sample_rate.store(sample_rate, Ordering::Relaxed);
        if !(1..=MAX_CHANNELS).contains(&channels) || !(8_000..=384_000).contains(&sample_rate) {
            self.error.store(FORMAT_CHANGED, Ordering::Relaxed);
            self.active.store(false, Ordering::Release);
            return;
        }
        self.active.store(true, Ordering::Release);
    }

    pub fn active(&self) -> bool {
        self.active.load(Ordering::Acquire)
    }

    pub fn stop(&self) {
        self.active.store(false, Ordering::Release);
    }

    pub fn fail(&self, code: u8) {
        if self.active() {
            let _ = self
                .error
                .compare_exchange(0, code, Ordering::AcqRel, Ordering::Relaxed);
            self.stop();
        }
    }

    pub fn error(&self) -> u8 {
        self.error.load(Ordering::Acquire)
    }

    pub fn finished(&self) -> bool {
        !self.active()
            && !self.writing.load(Ordering::Acquire)
            && self.read.load(Ordering::Acquire) == self.write.load(Ordering::Acquire)
    }

    /// Capture before input fade/trim/DSP. A full queue stops this recording,
    /// rather than silently splicing time out of the service or blocking audio.
    pub fn push(&self, frame: &[f32], sample_rate: u32) {
        if !self.active() {
            return;
        }
        if self
            .writing
            .compare_exchange(false, true, Ordering::Acquire, Ordering::Relaxed)
            .is_err()
        {
            self.fail(INPUT_LOST);
            return;
        }
        if !self.active() {
            self.writing.store(false, Ordering::Release);
            return;
        }
        let channels = self.channels.load(Ordering::Relaxed);
        if frame.len() != channels || sample_rate != self.sample_rate.load(Ordering::Relaxed) {
            self.fail(FORMAT_CHANGED);
        } else {
            let write = self.write.load(Ordering::Relaxed);
            let read = self.read.load(Ordering::Acquire);
            if write.wrapping_sub(read) >= self.capacity {
                self.fail(OVERFLOW);
            } else {
                let base = (write % self.capacity) * MAX_CHANNELS;
                for (index, sample) in frame.iter().enumerate() {
                    let sample = if sample.is_finite() { *sample } else { 0.0 };
                    self.samples[base + index].store(sample.to_bits(), Ordering::Relaxed);
                }
                self.write.store(write.wrapping_add(1), Ordering::Release);
            }
        }
        self.writing.store(false, Ordering::Release);
    }

    pub fn read(&self, output: &mut [f32], channels: usize) -> usize {
        if channels == 0
            || channels > MAX_CHANNELS
            || channels != self.channels.load(Ordering::Acquire)
        {
            return 0;
        }
        let read = self.read.load(Ordering::Relaxed);
        let available = self.write.load(Ordering::Acquire).wrapping_sub(read);
        let frames = available.min(output.len() / channels);
        for offset in 0..frames {
            let base = ((read.wrapping_add(offset)) % self.capacity) * MAX_CHANNELS;
            for channel in 0..channels {
                output[offset * channels + channel] =
                    f32::from_bits(self.samples[base + channel].load(Ordering::Relaxed));
            }
        }
        self.read
            .store(read.wrapping_add(frames), Ordering::Release);
        frames
    }
}

pub fn error_message(code: u8) -> Option<&'static str> {
    match code {
        OVERFLOW => Some("Recording stopped: the disk could not keep up. The saved tracks contain the aligned audio before the buffer filled."),
        FORMAT_CHANGED => Some("Recording stopped because the input format changed."),
        INPUT_LOST => Some("Recording stopped because the input device was interrupted. Live input recovery remains active."),
        WRITE_FAILED => Some("Recording stopped because audio could not be written to disk."),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn overflow_stops_capture_without_splicing_the_tracks() {
        let buffer = RecordBuffer::new(2);
        buffer.begin(2, 48_000);
        buffer.push(&[1.0, 2.0], 48_000);
        buffer.push(&[3.0, 4.0], 48_000);
        buffer.push(&[5.0, 6.0], 48_000);
        assert!(!buffer.active());
        assert_eq!(buffer.error(), OVERFLOW);
        let mut frames = [0.0; 8];
        assert_eq!(buffer.read(&mut frames, 2), 2);
        assert_eq!(&frames[..4], &[1.0, 2.0, 3.0, 4.0]);
        assert!(buffer.finished());
    }

    #[test]
    fn queue_wrap_keeps_raw_samples_and_alignment() {
        let buffer = RecordBuffer::new(3);
        buffer.begin(2, 48_000);
        for index in 0..100 {
            buffer.push(&[index as f32, -(index as f32)], 48_000);
            let mut frame = [0.0; 2];
            assert_eq!(buffer.read(&mut frame, 2), 1);
            assert_eq!(frame, [index as f32, -(index as f32)]);
        }
        assert_eq!(buffer.error(), 0);
    }

    #[test]
    fn format_changes_do_not_reinterpret_frames() {
        let buffer = RecordBuffer::new(2);
        buffer.begin(2, 48_000);
        buffer.push(&[1.0], 48_000);
        assert_eq!(buffer.error(), FORMAT_CHANGED);
        assert!(buffer.finished());
    }

    #[test]
    fn concurrent_producer_and_consumer_preserve_frame_order() {
        let buffer = std::sync::Arc::new(RecordBuffer::new(32_768));
        buffer.begin(2, 48_000);
        let producer = buffer.clone();
        let thread = std::thread::spawn(move || {
            for index in 0..20_000 {
                producer.push(&[index as f32, -(index as f32)], 48_000);
            }
            producer.stop();
        });
        let mut expected = 0;
        let mut frames = [0.0; 128];
        while !buffer.finished() {
            let count = buffer.read(&mut frames, 2);
            for &frame in frames[..count * 2].as_chunks::<2>().0 {
                assert_eq!(frame, [expected as f32, -(expected as f32)]);
                expected += 1;
            }
            std::thread::yield_now();
        }
        thread.join().unwrap();
        assert_eq!(expected, 20_000);
        assert_eq!(buffer.error(), 0);
    }
}
