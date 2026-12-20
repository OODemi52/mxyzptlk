use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

use super::{reader::SessionReader, session::Session};
#[cfg(test)]
use super::{
    session::{self, SessionState},
    wave,
};
use crate::persistence::MixProfile;
use mxyzptlk_audio_engine::{playback_tap, InputFormat, InputSink, InputSource, PlaybackClock};
use serde::Serialize;

const QUEUE_FRAMES: usize = 8192;
const PREFILL_FRAMES: usize = 4096;

#[derive(Clone)]
pub struct LiveState {
    pub device: Option<String>,
    pub mix: MixProfile,
}

#[derive(Clone, Debug, Serialize)]
pub struct PlaybackStatus {
    pub active: bool,
    pub playing: bool,
    pub program_enabled: bool,
    pub session_path: Option<String>,
    pub name: Option<String>,
    pub position_seconds: f64,
    pub duration_seconds: f64,
    pub loop_start_seconds: Option<f64>,
    pub loop_end_seconds: Option<f64>,
    pub underflow_frames: u64,
    pub error: Option<String>,
}

struct PlaybackJob {
    path: PathBuf,
    session: Session,
    live: LiveState,
    clock: Arc<PlaybackClock>,
    cancel: Arc<AtomicBool>,
    error: Arc<Mutex<Option<String>>>,
    thread: JoinHandle<()>,
    start: u64,
    loop_range: Option<(u64, u64)>,
    total_frames: u64,
}

impl PlaybackJob {
    fn position(&self) -> u64 {
        let absolute = self.start.saturating_add(self.clock.consumed_frames());
        match self.loop_range {
            Some((start, end)) if absolute >= end => start + (absolute - end) % (end - start),
            _ => absolute.min(self.total_frames),
        }
    }
    fn stop(self) {
        self.clock.set_playing(false);
        self.cancel.store(true, Ordering::Release);
        let _ = self.thread.join();
    }
}

pub struct Playback {
    active: AtomicBool,
    job: Mutex<Option<PlaybackJob>>,
}

impl Default for Playback {
    fn default() -> Self {
        Self::new()
    }
}

impl Playback {
    pub fn new() -> Self {
        Self {
            active: AtomicBool::new(false),
            job: Mutex::new(None),
        }
    }
    pub fn active(&self) -> bool {
        self.active.load(Ordering::Acquire)
    }

    #[cfg(test)]
    pub(crate) fn set_active_for_test(&self, active: bool) {
        self.active.store(active, Ordering::Release);
    }

    pub fn status(&self) -> Result<PlaybackStatus, String> {
        let job = self.job.lock().map_err(|_| "Playback unavailable.")?;
        let Some(job) = job.as_ref() else {
            return Ok(PlaybackStatus {
                active: false,
                playing: false,
                program_enabled: false,
                session_path: None,
                name: None,
                position_seconds: 0.0,
                duration_seconds: 0.0,
                loop_start_seconds: None,
                loop_end_seconds: None,
                underflow_frames: 0,
                error: None,
            });
        };
        let rate = job.session.sample_rate as f64;
        let error = job
            .error
            .lock()
            .map_err(|_| "Playback status unavailable.")?
            .clone();
        Ok(PlaybackStatus {
            active: true,
            playing: job.clock.playing(),
            program_enabled: job.clock.program_enabled(),
            session_path: Some(job.path.to_string_lossy().into_owned()),
            name: Some(job.session.name.clone()),
            position_seconds: job.position() as f64 / rate,
            duration_seconds: job.total_frames as f64 / rate,
            loop_start_seconds: job.loop_range.map(|range| range.0 as f64 / rate),
            loop_end_seconds: job.loop_range.map(|range| range.1 as f64 / rate),
            underflow_frames: job.clock.underflow_frames(),
            error,
        })
    }

    /// The returned source is paused and prefilled. Install it in the input
    /// manager before allowing play; no file reads occur in the engine callback.
    pub fn open(&self, path: &Path, live: LiveState) -> Result<(InputSource, Session), String> {
        let mut job = self.job.lock().map_err(|_| "Playback unavailable.")?;
        let live = job.as_ref().map(|job| job.live.clone()).unwrap_or(live);
        let (next, source) = prepare(path, live, 0, None, false, false)?;
        let session = next.session.clone();
        if let Some(previous) = job.replace(next) {
            previous.stop();
        }
        self.active.store(true, Ordering::Release);
        Ok((source, session))
    }

    pub fn set_playing(&self, playing: bool) -> Result<(), String> {
        let job = self.job.lock().map_err(|_| "Playback unavailable.")?;
        let job = job.as_ref().ok_or("Open a recording first.")?;
        if playing {
            if job
                .error
                .lock()
                .map_err(|_| "Playback status unavailable.")?
                .is_some()
            {
                return Err("Reopen or seek the recording after a playback error.".into());
            }
            if job.loop_range.is_none() && job.position() >= job.total_frames {
                return Err("Playback reached the end. Seek to an earlier position first.".into());
            }
        }
        job.clock.set_playing(playing);
        Ok(())
    }

    pub fn set_program_enabled(&self, enabled: bool) -> Result<(), String> {
        let job = self.job.lock().map_err(|_| "Playback unavailable.")?;
        job.as_ref()
            .ok_or("Open a recording first.")?
            .clock
            .set_program_enabled(enabled);
        Ok(())
    }

    pub fn seek(
        &self,
        seconds: f64,
        loop_range: Option<(f64, f64)>,
    ) -> Result<InputSource, String> {
        let mut slot = self.job.lock().map_err(|_| "Playback unavailable.")?;
        let job = slot.as_ref().ok_or("Open a recording first.")?;
        let rate = job.session.sample_rate as f64;
        let duration = job.total_frames as f64 / rate;
        if !seconds.is_finite() || seconds < 0.0 || seconds > duration {
            return Err("Seek position is outside the recording.".into());
        }
        let loop_frames = if let Some((start, end)) = loop_range {
            if !start.is_finite()
                || !end.is_finite()
                || start < 0.0
                || end > duration
                || end - start < 0.05
            {
                return Err("Loop must be inside the recording and at least 50 ms long.".into());
            }
            Some(((start * rate).round() as u64, (end * rate).round() as u64))
        } else {
            None
        };
        let mut frame = ((seconds * rate).round() as u64).min(job.total_frames);
        if let Some((start, end)) = loop_frames {
            if frame >= end {
                frame = start;
            }
        }
        let (next, source) = prepare(
            &job.path,
            job.live.clone(),
            frame,
            loop_frames,
            job.clock.playing(),
            job.clock.program_enabled(),
        )?;
        if let Some(previous) = slot.replace(next) {
            previous.stop();
        }
        Ok(source)
    }

    pub fn live_state(&self) -> Result<LiveState, String> {
        self.job
            .lock()
            .map_err(|_| "Playback unavailable.")?
            .as_ref()
            .map(|job| job.live.clone())
            .ok_or_else(|| "Playback is not active.".into())
    }

    pub fn close(&self) -> Result<(), String> {
        let mut slot = self.job.lock().map_err(|_| "Playback unavailable.")?;
        if let Some(job) = slot.take() {
            job.stop();
        }
        self.active.store(false, Ordering::Release);
        Ok(())
    }
}

impl Drop for Playback {
    fn drop(&mut self) {
        let _ = self.close();
    }
}

fn prepare(
    path: &Path,
    live: LiveState,
    start: u64,
    loop_range: Option<(u64, u64)>,
    playing: bool,
    program: bool,
) -> Result<(PlaybackJob, InputSource), String> {
    let mut reader = SessionReader::open(path)?;
    let total_frames = reader.total_frames;
    if total_frames == 0 {
        return Err("This recording contains no audio to play.".into());
    }
    reader.seek(start)?;
    let session = reader.session.clone();
    let format = InputFormat {
        channels: session.channels,
        sample_rate: session.sample_rate,
    };
    let (mut sink, source, clock) = playback_tap(format, QUEUE_FRAMES);
    let mut frame = vec![0.0; session.channels];
    for _ in 0..PREFILL_FRAMES {
        if !read_next(&mut reader, &mut frame, loop_range)? {
            clock.finish();
            break;
        }
        if !sink.push_frame(&frame) {
            return Err("Cannot prepare playback input.".into());
        }
    }
    let cancel = Arc::new(AtomicBool::new(false));
    let error = Arc::new(Mutex::new(None));
    let worker = PlaybackWorker {
        reader,
        sink,
        frame,
        loop_range,
        start,
        clock: clock.clone(),
        cancel: cancel.clone(),
        error: error.clone(),
    };
    let worker_clock = clock.clone();
    let worker_error = error.clone();
    clock.set_program_enabled(program);
    clock.set_playing(playing);
    let thread = thread::Builder::new()
        .name("mxyzptlk-playback".into())
        .spawn(move || {
            if std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| worker.run())).is_err() {
                if let Ok(mut error) = worker_error.lock() {
                    *error =
                        Some("Playback worker stopped unexpectedly. Reopen the recording.".into());
                }
                worker_clock.set_playing(false);
            }
        })
        .map_err(|error| format!("Cannot start playback: {error}"))?;
    Ok((
        PlaybackJob {
            path: path.to_owned(),
            session,
            live,
            clock,
            cancel,
            error,
            thread,
            start,
            loop_range,
            total_frames,
        },
        source,
    ))
}

fn read_next(
    reader: &mut SessionReader,
    frame: &mut [f32],
    loop_range: Option<(u64, u64)>,
) -> Result<bool, String> {
    if let Some((start, end)) = loop_range {
        if reader.position >= end {
            reader.seek(start)?;
        }
    }
    reader.read_frame(frame)
}

struct PlaybackWorker {
    reader: SessionReader,
    sink: InputSink,
    frame: Vec<f32>,
    loop_range: Option<(u64, u64)>,
    start: u64,
    clock: Arc<PlaybackClock>,
    cancel: Arc<AtomicBool>,
    error: Arc<Mutex<Option<String>>>,
}

impl PlaybackWorker {
    fn run(mut self) {
        let mut pending = false;
        while !self.cancel.load(Ordering::Acquire) {
            if !pending {
                match read_next(&mut self.reader, &mut self.frame, self.loop_range) {
                    Ok(true) => pending = true,
                    Ok(false) => {
                        self.clock.finish();
                        // Source reads include a few rate-converter lookahead
                        // frames. Allow that tail to drain before stopping.
                        if self.clock.consumed_frames().saturating_add(self.start)
                            >= self.reader.total_frames
                        {
                            thread::sleep(Duration::from_millis(20));
                            self.clock.set_playing(false);
                            break;
                        }
                        thread::sleep(Duration::from_millis(2));
                        continue;
                    }
                    Err(failure) => {
                        if let Ok(mut error) = self.error.lock() {
                            *error = Some(failure);
                        }
                        self.clock.set_playing(false);
                        break;
                    }
                }
            }
            if self.sink.push_frame(&self.frame) {
                pending = false;
            } else {
                thread::sleep(Duration::from_millis(2));
            }
        }
    }
}

#[cfg(test)]
pub(crate) mod test_support {
    use super::*;
    use mxyzptlk_audio_engine::{
        input_swap_channel, Engine, EngineConfiguration, EngineStateSnapshot,
    };
    use std::fs;
    use std::sync::atomic::AtomicU64;

    static NEXT: AtomicU64 = AtomicU64::new(0);

    pub struct TestSession {
        pub root: PathBuf,
    }

    impl TestSession {
        pub fn new(parts: &[usize]) -> Self {
            let root = std::env::temp_dir().join(format!(
                "mxyzptlk-playback-test-{}-{}-{}",
                std::process::id(),
                crate::persistence::now_epoch_ms(),
                NEXT.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir(&root).unwrap();
            let mix = profile(0.5);
            let mut start = 0;
            for (index, frames) in parts.iter().copied().enumerate() {
                for channel in 0..2 {
                    let mut wave = wave::WaveWriter::create(
                        &root.join(session::track_name(channel, index)),
                        8_000,
                        1,
                    )
                    .unwrap();
                    for frame in start..start + frames {
                        wave.write_bytes(&sample(frame, channel).to_le_bytes())
                            .unwrap();
                    }
                    wave.checkpoint().unwrap();
                }
                start += frames;
            }
            session::save(
                &root,
                &Session {
                    version: 1,
                    name: "Playback test".into(),
                    created_at_epoch_ms: 1,
                    sample_rate: 8_000,
                    channels: 2,
                    input_device: "Test source".into(),
                    track_names: vec!["First".into(), "Second".into()],
                    state: SessionState::Complete,
                    error: None,
                    segments: parts
                        .iter()
                        .enumerate()
                        .map(|(index, frames)| session::Segment {
                            index,
                            frames: *frames as u64,
                        })
                        .collect(),
                    mix: mix.clone(),
                },
            )
            .unwrap();
            Self { root }
        }

        pub fn path(&self) -> String {
            self.root.to_string_lossy().into_owned()
        }
    }

    impl Drop for TestSession {
        fn drop(&mut self) {
            // Exclusively created test directory; never a user recording.
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    pub fn sample(frame: usize, channel: usize) -> f32 {
        ((frame * 2 + channel) % 1024) as f32 / 1024.0
    }

    pub fn configuration() -> EngineConfiguration {
        EngineConfiguration {
            sample_rate: 8_000,
            block_size: 64,
            channel_count: 2,
            bus_count: 1,
        }
    }

    pub fn profile(gain: f32) -> MixProfile {
        let config = configuration();
        let (_control, input) = input_swap_channel(config);
        let engine = Engine::new(config, input);
        let handle = engine.handle();
        handle.parameters.channel(0).unwrap().set_gain_linear(gain);
        let routing = handle.routing.read().unwrap().snapshot();
        MixProfile {
            engine: EngineStateSnapshot::from_params(config, &handle.parameters),
            routing,
            linking: Default::default(),
            mute_groups: Default::default(),
            updated_at_epoch_ms: 1,
        }
    }

    pub fn live() -> LiveState {
        LiveState {
            device: Some("original-x32".into()),
            mix: profile(0.25),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::test_support::{live, profile, sample, TestSession};
    use super::*;
    use std::fs;
    use std::time::Instant;

    #[test]
    fn reader_preserves_track_alignment_across_segments_and_seeks() {
        let recording = TestSession::new(&[2, 0, 3, 4]);
        let original = fs::read(recording.root.join(session::track_name(0, 0))).unwrap();
        let mut reader = SessionReader::open(&recording.root).unwrap();
        let mut frame = [0.0; 2];
        for index in 0..9 {
            assert!(reader.read_frame(&mut frame).unwrap());
            assert_eq!(frame, [sample(index, 0), sample(index, 1)]);
        }
        assert!(!reader.read_frame(&mut frame).unwrap());
        for index in [4, 1, 8, 2, 0] {
            reader.seek(index).unwrap();
            assert!(reader.read_frame(&mut frame).unwrap());
            assert_eq!(
                frame,
                [sample(index as usize, 0), sample(index as usize, 1)]
            );
        }
        reader.seek(9).unwrap();
        assert!(!reader.read_frame(&mut frame).unwrap());
        assert!(reader.seek(10).is_err());
        assert_eq!(reader.position, 9);
        assert_eq!(
            fs::read(recording.root.join(session::track_name(0, 0))).unwrap(),
            original
        );
    }

    #[test]
    fn failed_seek_keeps_the_previous_reader_usable() {
        let recording = TestSession::new(&[2, 2]);
        let mut reader = SessionReader::open(&recording.root).unwrap();
        fs::remove_file(recording.root.join(session::track_name(1, 1))).unwrap();
        assert!(reader.seek(2).is_err());
        assert_eq!(reader.position, 0);
        let mut frame = [0.0; 2];
        assert!(reader.read_frame(&mut frame).unwrap());
        assert_eq!(frame, [sample(0, 0), sample(0, 1)]);
    }

    #[test]
    fn recovered_prefix_is_playable_but_unrecovered_failure_is_not() {
        let recording = TestSession::new(&[4, 2]);
        let mut metadata = session::load(&recording.root).unwrap();
        metadata.state = SessionState::Failed;
        session::save(&recording.root, &metadata).unwrap();
        assert!(SessionReader::open(&recording.root).is_err());
        metadata.state = SessionState::Interrupted;
        metadata.segments[0].frames = 2;
        metadata.segments[1].frames = 0;
        session::save(&recording.root, &metadata).unwrap();
        let mut reader = SessionReader::open(&recording.root).unwrap();
        let mut frame = [0.0; 2];
        assert!(reader.read_frame(&mut frame).unwrap());
        assert!(reader.read_frame(&mut frame).unwrap());
        assert!(!reader.read_frame(&mut frame).unwrap());
        assert_eq!(frame, [sample(1, 0), sample(1, 1)]);
    }

    #[test]
    fn loop_repeats_the_exact_frames_across_file_boundaries() {
        let recording = TestSession::new(&[300, 0, 400, 300]);
        let playback = Playback::new();
        let _ = playback.open(&recording.root, live()).unwrap();
        let mut source = playback
            .seek(200.0 / 8_000.0, Some((200.0 / 8_000.0, 700.0 / 8_000.0)))
            .unwrap();
        playback.set_playing(true).unwrap();
        let mut frame = [0.0; 2];
        for offset in 0..1_500 {
            assert!(source.pop_frame(&mut frame));
            let index = 200 + offset % 500;
            assert_eq!(frame, [sample(index, 0), sample(index, 1)]);
        }
        let status = playback.status().unwrap();
        assert_eq!(status.position_seconds, 200.0 / 8_000.0);
        assert_eq!(status.underflow_frames, 0);
        assert!(status.playing);
    }

    #[test]
    fn pause_resume_and_eof_report_the_real_source_position() {
        let recording = TestSession::new(&[100]);
        let playback = Playback::new();
        let (mut source, _) = playback.open(&recording.root, live()).unwrap();
        let mut frame = [0.0; 2];
        assert!(!source.pop_frame(&mut frame));
        playback.set_playing(true).unwrap();
        for index in 0..32 {
            assert!(source.pop_frame(&mut frame));
            assert_eq!(frame[0], sample(index, 0));
        }
        playback.set_playing(false).unwrap();
        for _ in 0..32 {
            assert!(!source.pop_frame(&mut frame));
        }
        assert_eq!(playback.status().unwrap().position_seconds, 32.0 / 8_000.0);
        playback.set_playing(true).unwrap();
        for index in 32..100 {
            assert!(source.pop_frame(&mut frame));
            assert_eq!(frame[0], sample(index, 0));
        }
        let deadline = Instant::now() + Duration::from_secs(2);
        while playback.status().unwrap().playing {
            assert!(Instant::now() < deadline, "EOF did not stop playback");
            thread::sleep(Duration::from_millis(2));
        }
        let status = playback.status().unwrap();
        assert_eq!(status.position_seconds, status.duration_seconds);
        assert_eq!(status.underflow_frames, 0);
        assert!(playback.set_playing(true).is_err());
        source = playback.seek(0.0, None).unwrap();
        playback.set_playing(true).unwrap();
        assert!(source.pop_frame(&mut frame));
        assert_eq!(frame[0], sample(0, 0));
    }

    #[test]
    fn reopening_or_failed_open_never_replaces_the_original_live_backup() {
        let first = TestSession::new(&[100]);
        let second = TestSession::new(&[200]);
        let playback = Playback::new();
        let _ = playback.open(&first.root, live()).unwrap();
        let _ = playback
            .open(
                &second.root,
                LiveState {
                    device: Some("not-the-live-source".into()),
                    mix: profile(0.75),
                },
            )
            .unwrap();
        let saved = playback.live_state().unwrap();
        assert_eq!(saved.device.as_deref(), Some("original-x32"));
        assert!(
            (10.0_f32.powf(saved.mix.engine.channels[0].gain_db / 20.0) - 0.25).abs() < 0.000_1
        );
        assert!(playback.open(&second.root.join("missing"), live()).is_err());
        assert_eq!(
            playback.status().unwrap().session_path.as_deref(),
            Some(second.path().as_str())
        );
        assert_eq!(
            playback.live_state().unwrap().device.as_deref(),
            Some("original-x32")
        );
    }
}
