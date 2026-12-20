use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use mxyzptlk_audio_engine::{
    input_swap_channel, playback_tap, Engine, EngineConfiguration, InputFormat, InputSwap,
};
use serde::{Deserialize, Serialize};

use super::reader::SessionReader;
use super::{session, wave};
use crate::persistence::{now_epoch_ms, MixProfile};
use crate::services::persistence::configure_offline_engine;

const BLOCK_FRAMES: usize = 256;
const MIN_TAIL_SECONDS: f64 = 2.0;
const STATUS_INTERVAL: Duration = Duration::from_millis(100);
const CHECKPOINT_INTERVAL: Duration = Duration::from_secs(5);
static NEXT_EXPORT: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Debug, Default, Serialize)]
pub struct ExportStatus {
    pub exporting: bool,
    pub cancelling: bool,
    pub complete: bool,
    pub cancelled: bool,
    pub session_path: Option<String>,
    /// The unique export folder; contains mix.wav and its frozen mix metadata.
    pub output_path: Option<String>,
    pub sample_rate: u32,
    pub frames: u64,
    pub total_frames: u64,
    pub files: usize,
    pub error: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum ExportState {
    Rendering,
    Complete,
    Cancelled,
    Failed,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct ExportPart {
    file: String,
    frames: u64,
}

#[derive(Serialize, Deserialize)]
struct ExportManifest {
    version: u32,
    created_at_epoch_ms: u64,
    source_session: String,
    sample_rate: u32,
    source_frames: u64,
    tail_frames: u64,
    state: ExportState,
    parts: Vec<ExportPart>,
    mix: MixProfile,
    error: Option<String>,
}

struct ExportJob {
    cancel: Arc<AtomicBool>,
    thread: JoinHandle<()>,
}

/// Owns one bounded-memory offline renderer. It never receives AppState or a
/// live EngineHandle, so export cannot change device routing or the live mix.
pub struct Exporter {
    job: Mutex<Option<ExportJob>>,
    status: Arc<Mutex<ExportStatus>>,
}

impl Default for Exporter {
    fn default() -> Self {
        Self::new()
    }
}

impl Exporter {
    pub fn new() -> Self {
        Self {
            job: Mutex::new(None),
            status: Arc::new(Mutex::new(ExportStatus::default())),
        }
    }

    pub fn start(&self, session_path: PathBuf, mix: MixProfile) -> Result<ExportStatus, String> {
        let mut job = self.job.lock().map_err(|_| "Export worker unavailable.")?;
        if job.as_ref().is_some_and(|job| !job.thread.is_finished()) {
            return Err("An export is already running or finishing.".into());
        }
        if let Some(previous) = job.take() {
            previous
                .thread
                .join()
                .map_err(|_| "The previous export worker failed.")?;
        }
        let session_path = session_path
            .canonicalize()
            .map_err(|error| format!("Cannot open recording for export: {error}"))?;
        let session = session::load(&session_path)?;
        if session.frames() == 0 {
            return Err("This recording contains no audio to export.".into());
        }
        let tail_frames = export_tail_frames(&mix, session.sample_rate);
        let total_frames = session
            .frames()
            .checked_add(tail_frames)
            .ok_or("Recording is too long to export.")?;
        *self
            .status
            .lock()
            .map_err(|_| "Export status unavailable.")? = ExportStatus {
            exporting: true,
            session_path: Some(session_path.to_string_lossy().into_owned()),
            sample_rate: session.sample_rate,
            total_frames,
            ..Default::default()
        };
        let status = self.status.clone();
        let cancel = Arc::new(AtomicBool::new(false));
        let worker_cancel = cancel.clone();
        let thread = thread::Builder::new()
            .name("mxyzptlk-export".into())
            .spawn(move || {
                let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    export_session(
                        &session_path,
                        mix,
                        &worker_cancel,
                        &status,
                        tail_frames,
                        wave::MAX_MONO_FRAMES / 2,
                    )
                }));
                let result = result.unwrap_or_else(|_| {
                    Err("Export worker stopped unexpectedly. Partial files are retained.".into())
                });
                finish_status(&status, result);
            });
        match thread {
            Ok(thread) => *job = Some(ExportJob { cancel, thread }),
            Err(error) => {
                let message = format!("Cannot start export: {error}");
                finish_status(&self.status, Err(message.clone()));
                return Err(message);
            }
        }
        drop(job);
        self.status()
    }

    pub fn status(&self) -> Result<ExportStatus, String> {
        self.status
            .lock()
            .map(|status| status.clone())
            .map_err(|_| "Export status unavailable.".into())
    }

    /// Cancellation is nonblocking. The worker closes valid WAVE headers and
    /// retains completed/partial parts before reporting its final status.
    pub fn cancel(&self) -> Result<ExportStatus, String> {
        let job = self.job.lock().map_err(|_| "Export worker unavailable.")?;
        if let Some(job) = job.as_ref().filter(|job| !job.thread.is_finished()) {
            job.cancel.store(true, Ordering::Release);
            let mut status = self
                .status
                .lock()
                .map_err(|_| "Export status unavailable.")?;
            if status.exporting {
                status.cancelling = true;
            }
        }
        drop(job);
        self.status()
    }

    /// App shutdown must finish the current file headers before Tauri exits;
    /// process exit does not guarantee AppState's destructor will run.
    pub fn shutdown(&self) -> Result<(), String> {
        let mut job = self.job.lock().map_err(|_| "Export worker unavailable.")?;
        if let Some(job) = job.take() {
            job.cancel.store(true, Ordering::Release);
            job.thread
                .join()
                .map_err(|_| "Export worker failed while finalizing its partial files.")?;
        }
        Ok(())
    }
}

impl Drop for Exporter {
    fn drop(&mut self) {
        let _ = self.shutdown();
    }
}

fn finish_status(status: &Mutex<ExportStatus>, result: Result<ExportState, String>) {
    let mut status = status.lock().unwrap_or_else(|error| error.into_inner());
    status.exporting = false;
    status.cancelling = false;
    match result {
        Ok(ExportState::Complete) => status.complete = true,
        Ok(ExportState::Cancelled) => status.cancelled = true,
        Ok(_) => status.error = Some("Export did not complete.".into()),
        Err(error) => status.error = Some(error),
    }
}

fn export_tail_frames(mix: &MixProfile, sample_rate: u32) -> u64 {
    let reverb = &mix.engine.reverb;
    let seconds = if reverb.enabled {
        let decay = if reverb.decay_seconds.is_finite() {
            reverb.decay_seconds.clamp(0.2, 8.0)
        } else {
            1.8
        };
        MIN_TAIL_SECONDS.max(decay as f64 + 0.5)
    } else {
        MIN_TAIL_SECONDS
    };
    // Allow repeats through -60 dB plus settling time. The feedback limit
    // bounds this even for a one-second delay. Chorus fits the minimum tail.
    let delay = mix.engine.delay;
    let seconds = if delay.enabled && delay.valid_controls() {
        let repeats = if delay.feedback > 0.0 {
            (-3.0 / (delay.feedback as f64).log10()).ceil() + 1.0
        } else {
            1.0
        };
        seconds.max(repeats * delay.time_ms as f64 / 1000.0 + 0.5)
    } else {
        seconds
    };
    (seconds * sample_rate as f64).ceil() as u64
}

fn export_session(
    path: &Path,
    mix: MixProfile,
    cancel: &AtomicBool,
    status: &Mutex<ExportStatus>,
    tail_frames: u64,
    segment_frames: u64,
) -> Result<ExportState, String> {
    let mut reader = SessionReader::open(path)?;
    let source_frames = reader.session.frames();
    let total_frames = source_frames
        .checked_add(tail_frames)
        .ok_or("Recording is too long to export.")?;
    let output_path = create_directory(path)?;
    let mut manifest = ExportManifest {
        version: 1,
        created_at_epoch_ms: now_epoch_ms(),
        source_session: path.to_string_lossy().into_owned(),
        sample_rate: reader.session.sample_rate,
        source_frames,
        tail_frames,
        state: ExportState::Rendering,
        parts: Vec::new(),
        mix,
        error: None,
    };
    {
        let mut status = status.lock().map_err(|_| "Export status unavailable.")?;
        status.output_path = Some(output_path.to_string_lossy().into_owned());
        status.sample_rate = reader.session.sample_rate;
        status.total_frames = total_frames;
    }
    write_manifest(&output_path, &manifest)?;
    let mut output = StereoFiles::new(
        output_path.clone(),
        reader.session.sample_rate,
        segment_frames,
    );
    let result = render(
        &mut reader,
        &mut manifest,
        &mut output,
        total_frames,
        cancel,
        status,
    );
    // Also run this after cancellation or a rendering failure. Existing parts
    // are never removed; their headers describe the frames successfully written.
    let checkpoint = output.checkpoint();
    update_progress(status, &output);
    manifest.parts = output.parts;
    let failure = result.as_ref().err().cloned().or_else(|| checkpoint.err());
    manifest.state = if failure.is_some() {
        ExportState::Failed
    } else if result == Ok(true) {
        ExportState::Cancelled
    } else {
        ExportState::Complete
    };
    manifest.error = failure.clone();
    let metadata_result = write_manifest(&output_path, &manifest);
    if let Some(error) = failure {
        return Err(match metadata_result {
            Ok(()) => error,
            Err(metadata_error) => format!("{error} {metadata_error}"),
        });
    }
    metadata_result?;
    Ok(manifest.state)
}

fn render(
    reader: &mut SessionReader,
    manifest: &mut ExportManifest,
    output: &mut StereoFiles,
    total_frames: u64,
    cancel: &AtomicBool,
    status: &Mutex<ExportStatus>,
) -> Result<bool, String> {
    let mix = &manifest.mix;
    let channel_count = mix.engine.channels.len();
    let bus_count = mix.engine.buses.len();
    if !(1..=32).contains(&channel_count) || !(1..=32).contains(&bus_count) {
        return Err("Export mix has an unsupported channel or bus count.".into());
    }
    let configuration = EngineConfiguration {
        sample_rate: reader.session.sample_rate,
        block_size: BLOCK_FRAMES,
        channel_count,
        bus_count,
    };
    let (control, input) = input_swap_channel(configuration);
    let mut engine = Engine::new(configuration, input);
    configure_offline_engine(&engine.handle(), mix)?;
    let (mut sink, source, clock) = playback_tap(
        InputFormat {
            sample_rate: configuration.sample_rate,
            channels: reader.session.channels,
        },
        BLOCK_FRAMES * 2,
    );
    clock.set_program_enabled(true);
    clock.set_playing(true);
    control
        .send(InputSwap::Set { swap_id: 1, source })
        .map_err(str::to_string)?;
    let mut input_frame = vec![0.0; reader.session.channels];

    // Prime the SAME source with silence, on whole-block boundaries. This
    // settles input/fader/send ramps without consuming or fading the opening
    // of the recording. No live device or live-engine state participates.
    let preroll = (configuration.sample_rate as usize / 20).div_ceil(BLOCK_FRAMES) * BLOCK_FRAMES;
    for _ in 0..preroll / BLOCK_FRAMES {
        if cancel.load(Ordering::Acquire) {
            return Ok(true);
        }
        for _ in 0..BLOCK_FRAMES {
            if !sink.push_frame(&input_frame) {
                return Err("Offline input queue overflowed during preparation.".into());
            }
        }
        for _ in 0..BLOCK_FRAMES {
            engine.next_output_frame();
        }
    }

    let latency = engine.latency_frames() as u64;
    let render_frames = total_frames
        .checked_add(latency)
        .ok_or("Export length overflowed.")?;
    let mut rendered = 0_u64;
    let source_frames = reader.session.frames();
    let mut bytes = Vec::with_capacity(BLOCK_FRAMES * 8);
    let mut last_status = Instant::now();
    let mut last_checkpoint = Instant::now();
    let mut checkpoint_parts = 0;
    let mut source_finished = false;
    while rendered < render_frames {
        if cancel.load(Ordering::Acquire) {
            return Ok(true);
        }
        for _ in 0..BLOCK_FRAMES {
            if reader.position < source_frames {
                if !reader.read_frame(&mut input_frame)? {
                    return Err("Recording ended before its declared length.".into());
                }
            } else {
                input_frame.fill(0.0);
                if !source_finished {
                    clock.finish();
                    source_finished = true;
                }
            }
            if !sink.push_frame(&input_frame) {
                return Err("Offline input queue overflowed.".into());
            }
        }
        bytes.clear();
        for _ in 0..BLOCK_FRAMES {
            let frame = engine.next_output_frame().program;
            if (latency..render_frames).contains(&rendered) {
                bytes.extend_from_slice(&frame[0].to_le_bytes());
                bytes.extend_from_slice(&frame[1].to_le_bytes());
            }
            rendered += 1;
        }
        output.write(&bytes)?;
        if last_status.elapsed() >= STATUS_INTERVAL {
            update_progress(status, output);
            last_status = Instant::now();
        }
        if last_checkpoint.elapsed() >= CHECKPOINT_INTERVAL
            || output.parts.len() != checkpoint_parts
        {
            output.checkpoint()?;
            manifest.parts = output.parts.clone();
            write_manifest(&output.root, manifest)?;
            checkpoint_parts = output.parts.len();
            last_checkpoint = Instant::now();
        }
        // Give the live audio/device threads a scheduling opportunity while
        // exporting faster than real time on the same computer.
        thread::yield_now();
    }
    Ok(cancel.load(Ordering::Acquire))
}

struct StereoFiles {
    root: PathBuf,
    sample_rate: u32,
    segment_frames: u64,
    wave: Option<wave::WaveWriter>,
    parts: Vec<ExportPart>,
    frames: u64,
}

impl StereoFiles {
    fn new(root: PathBuf, sample_rate: u32, segment_frames: u64) -> Self {
        Self {
            root,
            sample_rate,
            segment_frames: segment_frames.clamp(1, wave::MAX_MONO_FRAMES / 2),
            wave: None,
            parts: Vec::new(),
            frames: 0,
        }
    }

    fn write(&mut self, mut bytes: &[u8]) -> Result<(), String> {
        if !bytes.len().is_multiple_of(8) {
            return Err("Export buffer does not contain complete stereo frames.".into());
        }
        while !bytes.is_empty() {
            if self
                .parts
                .last()
                .is_some_and(|part| part.frames == self.segment_frames)
            {
                self.checkpoint()?;
                self.wave = None;
            }
            if self.wave.is_none() {
                let file = if self.parts.is_empty() {
                    "mix.wav".into()
                } else {
                    format!("mix-part-{:03}.wav", self.parts.len() + 1)
                };
                self.wave = Some(
                    wave::WaveWriter::create(&self.root.join(&file), self.sample_rate, 2)
                        .map_err(|error| format!("Cannot create stereo export: {error}"))?,
                );
                self.parts.push(ExportPart { file, frames: 0 });
            }
            let part = self.parts.last_mut().ok_or("Export part is unavailable.")?;
            let frames = (bytes.len() / 8) as u64;
            let take = frames.min(self.segment_frames - part.frames) as usize * 8;
            self.wave
                .as_mut()
                .ok_or("Export writer is unavailable.")?
                .write_bytes(&bytes[..take])
                .map_err(|error| format!("Cannot write stereo export: {error}"))?;
            part.frames += (take / 8) as u64;
            self.frames += (take / 8) as u64;
            bytes = &bytes[take..];
        }
        Ok(())
    }

    fn checkpoint(&mut self) -> Result<(), String> {
        if let Some(wave) = &mut self.wave {
            wave.checkpoint()
                .map_err(|error| format!("Cannot finalize stereo export: {error}"))?;
        }
        Ok(())
    }
}

fn update_progress(status: &Mutex<ExportStatus>, output: &StereoFiles) {
    let mut status = status.lock().unwrap_or_else(|error| error.into_inner());
    status.frames = output.frames;
    status.files = output.parts.len();
}

fn create_directory(session: &Path) -> Result<PathBuf, String> {
    let session = session.canonicalize().map_err(|error| error.to_string())?;
    let exports = session.join("exports");
    fs::create_dir_all(&exports)
        .map_err(|error| format!("Cannot create exports folder: {error}"))?;
    let exports = exports.canonicalize().map_err(|error| error.to_string())?;
    if exports.parent() != Some(session.as_path()) {
        return Err("The exports folder must be inside its recording session.".into());
    }
    for _ in 0..100 {
        let path = exports.join(format!(
            "mix-{}-{}",
            now_epoch_ms(),
            NEXT_EXPORT.fetch_add(1, Ordering::Relaxed)
        ));
        match fs::create_dir(&path) {
            Ok(()) => return Ok(path),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!("Cannot create unique export folder: {error}")),
        }
    }
    Err("Cannot choose a unique export folder.".into())
}

fn write_manifest(root: &Path, manifest: &ExportManifest) -> Result<(), String> {
    let temporary = root.join(format!(
        "export-{}.tmp",
        NEXT_EXPORT.fetch_add(1, Ordering::Relaxed)
    ));
    let bytes = serde_json::to_vec_pretty(manifest).map_err(|error| error.to_string())?;
    let result = (|| -> std::io::Result<()> {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
        fs::rename(&temporary, root.join("export.json"))?;
        #[cfg(unix)]
        File::open(root)?.sync_all()?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result.map_err(|error| format!("Cannot save export metadata: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use mxyzptlk_audio_engine::{ChannelSource, EngineStateSnapshot};
    use std::io::Read;
    use std::sync::Barrier;

    struct TestSession {
        root: PathBuf,
        mix: MixProfile,
    }

    impl TestSession {
        fn new(frames: usize, sample: impl Fn(usize) -> [f32; 2]) -> Self {
            let root = std::env::temp_dir().join(format!(
                "mxyzptlk-export-test-{}-{}-{}",
                std::process::id(),
                now_epoch_ms(),
                NEXT_EXPORT.fetch_add(1, Ordering::Relaxed),
            ));
            fs::create_dir(&root).unwrap();
            let mix = mix();
            for channel in 0..2 {
                let path = root.join(session::track_name(channel, 0));
                let mut writer = wave::WaveWriter::create(&path, 8_000, 1).unwrap();
                for index in 0..frames {
                    writer
                        .write_bytes(&sample(index)[channel].to_le_bytes())
                        .unwrap();
                }
                writer.checkpoint().unwrap();
            }
            session::save(
                &root,
                &session::Session {
                    version: 1,
                    name: "Export test".into(),
                    created_at_epoch_ms: now_epoch_ms(),
                    sample_rate: 8_000,
                    channels: 2,
                    input_device: "Test multichannel source".into(),
                    track_names: vec!["Left".into(), "Right".into()],
                    state: session::SessionState::Complete,
                    error: None,
                    segments: vec![session::Segment {
                        index: 0,
                        frames: frames as u64,
                    }],
                    mix: mix.clone(),
                },
            )
            .unwrap();
            Self { root, mix }
        }

        fn export(
            &self,
            mix: MixProfile,
            tail_frames: u64,
            segment_frames: u64,
        ) -> (ExportStatus, ExportManifest) {
            let status = Mutex::new(ExportStatus::default());
            let result = export_session(
                &self.root,
                mix,
                &AtomicBool::new(false),
                &status,
                tail_frames,
                segment_frames,
            );
            finish_status(&status, result);
            let status = status.into_inner().unwrap();
            assert!(status.complete, "{:?}", status.error);
            let manifest = serde_json::from_reader(
                File::open(Path::new(status.output_path.as_ref().unwrap()).join("export.json"))
                    .unwrap(),
            )
            .unwrap();
            (status, manifest)
        }
    }

    impl Drop for TestSession {
        fn drop(&mut self) {
            // This directory was exclusively created by this test helper.
            let _ = fs::remove_dir_all(&self.root);
        }
    }

    fn configuration() -> EngineConfiguration {
        EngineConfiguration {
            sample_rate: 8_000,
            block_size: BLOCK_FRAMES,
            channel_count: 2,
            bus_count: 1,
        }
    }

    fn mix() -> MixProfile {
        let config = configuration();
        let (_control, input) = input_swap_channel(config);
        let engine = Engine::new(config, input);
        let handle = engine.handle();
        handle.parameters.channel(0).unwrap().set_pan(-1.0);
        handle.parameters.channel(0).unwrap().set_gain_linear(0.5);
        handle.parameters.channel(1).unwrap().set_pan(1.0);
        handle.parameters.channel(1).unwrap().set_gain_linear(0.25);
        handle.parameters.master().set_gain_linear(0.8);
        let routing = handle.routing.read().unwrap().snapshot();
        MixProfile {
            engine: EngineStateSnapshot::from_params(config, &handle.parameters),
            routing,
            linking: Default::default(),
            mute_groups: Default::default(),
            updated_at_epoch_ms: now_epoch_ms(),
        }
    }

    fn read_output(status: &ExportStatus, manifest: &ExportManifest) -> Vec<[f32; 2]> {
        let mut frames = Vec::new();
        for part in &manifest.parts {
            let mut file =
                File::open(Path::new(status.output_path.as_ref().unwrap()).join(&part.file))
                    .unwrap();
            let (rate, channels, count) = wave::read_header(&mut file).unwrap();
            assert_eq!(
                (rate, channels, count),
                (status.sample_rate, 2, part.frames)
            );
            for _ in 0..count {
                let mut bytes = [0; 8];
                file.read_exact(&mut bytes).unwrap();
                frames.push([
                    f32::from_le_bytes(bytes[..4].try_into().unwrap()),
                    f32::from_le_bytes(bytes[4..].try_into().unwrap()),
                ]);
            }
        }
        frames
    }

    #[test]
    fn export_preserves_first_and_last_samples_with_correct_pan_gain_and_length() {
        let recording = TestSession::new(513, |frame| match frame {
            0 => [0.4, -0.8],
            512 => [0.2, -0.4],
            _ => [0.0, 0.0],
        });
        let (status, manifest) =
            recording.export(recording.mix.clone(), 8, wave::MAX_MONO_FRAMES / 2);
        let frames = read_output(&status, &manifest);
        assert_eq!(frames.len(), 521);
        assert_eq!(status.frames, 521);
        assert_eq!(status.files, 1);
        assert_eq!(manifest.parts[0].file, "mix.wav");
        for (actual, expected) in frames[0].into_iter().zip([0.16, -0.16]) {
            assert!(
                (actual - expected).abs() < 0.000_01,
                "first sample {actual}"
            );
        }
        for (actual, expected) in frames[512].into_iter().zip([0.08, -0.08]) {
            assert!((actual - expected).abs() < 0.000_01, "last sample {actual}");
        }
        assert!(frames[513..]
            .iter()
            .all(|frame| frame.iter().all(|sample| sample.abs() < 0.000_001)));
        assert_eq!(manifest.state, ExportState::Complete);
    }

    #[test]
    fn export_uses_frozen_routing_without_changing_live_state_or_source_tracks() {
        let recording = TestSession::new(32, |_| [0.1, 0.8]);
        let track = recording.root.join(session::track_name(1, 0));
        let original = fs::read(&track).unwrap();
        let config = configuration();
        let (_control, input) = input_swap_channel(config);
        let live = Engine::new(config, input);
        let handle = live.handle();
        let before =
            serde_json::to_value(EngineStateSnapshot::from_params(config, &handle.parameters))
                .unwrap();
        let mut mix = recording.mix.clone();
        mix.routing.channel_sources = vec![
            ChannelSource::InputChannel { channel_index: 1 },
            ChannelSource::Off,
        ];
        let (status, manifest) = recording.export(mix, 0, wave::MAX_MONO_FRAMES / 2);
        let frames = read_output(&status, &manifest);
        assert!(frames
            .iter()
            .all(|frame| (frame[0] - 0.32).abs() < 0.000_01 && frame[1].abs() < 0.000_01));
        assert_eq!(fs::read(&track).unwrap(), original);
        assert_eq!(
            serde_json::to_value(EngineStateSnapshot::from_params(config, &handle.parameters))
                .unwrap(),
            before
        );
        assert!(matches!(
            manifest.mix.routing.channel_sources[0],
            ChannelSource::InputChannel { channel_index: 1 }
        ));
    }

    #[test]
    fn long_export_parts_keep_exact_alignment_and_unique_destinations() {
        let recording =
            TestSession::new(7, |index| [index as f32 / 100.0, -(index as f32) / 100.0]);
        let (split, split_manifest) = recording.export(recording.mix.clone(), 8, 4);
        let (whole, whole_manifest) = recording.export(recording.mix.clone(), 8, 100);
        assert_ne!(split.output_path, whole.output_path);
        assert_eq!(
            split_manifest
                .parts
                .iter()
                .map(|part| part.frames)
                .collect::<Vec<_>>(),
            [4, 4, 4, 3]
        );
        assert_eq!(split.files, 4);
        assert_eq!(
            read_output(&split, &split_manifest),
            read_output(&whole, &whole_manifest)
        );
    }

    #[test]
    fn cancelled_export_keeps_a_manifest_and_leaves_original_audio_intact() {
        let recording = TestSession::new(8, |_| [0.25, -0.25]);
        let status = Mutex::new(ExportStatus {
            exporting: true,
            ..Default::default()
        });
        let result = export_session(
            &recording.root,
            recording.mix.clone(),
            &AtomicBool::new(true),
            &status,
            8,
            100,
        );
        assert_eq!(result, Ok(ExportState::Cancelled));
        finish_status(&status, result);
        let status = status.into_inner().unwrap();
        assert!(status.cancelled);
        assert!(!status.exporting);
        let manifest: ExportManifest = serde_json::from_reader(
            File::open(Path::new(status.output_path.as_ref().unwrap()).join("export.json"))
                .unwrap(),
        )
        .unwrap();
        assert_eq!(manifest.state, ExportState::Cancelled);
        assert_eq!(session::load(&recording.root).unwrap().frames(), 8);
        assert!(recording.root.join(session::track_name(0, 0)).is_file());
    }

    #[test]
    fn cancelling_a_running_render_finalizes_the_partial_stereo_file() {
        let recording = TestSession::new(1, |_| [0.25, -0.25]);
        let cancel = Arc::new(AtomicBool::new(false));
        let status = Arc::new(Mutex::new(ExportStatus {
            exporting: true,
            ..Default::default()
        }));
        let worker_cancel = cancel.clone();
        let worker_status = status.clone();
        let path = recording.root.clone();
        let mix = recording.mix.clone();
        let thread = thread::spawn(move || {
            // A long synthetic tail lets cancellation be observed without
            // constructing a large source recording in memory or on disk.
            let result = export_session(
                &path,
                mix,
                &worker_cancel,
                &worker_status,
                8_000_000,
                wave::MAX_MONO_FRAMES / 2,
            );
            finish_status(&worker_status, result);
        });
        let deadline = Instant::now() + Duration::from_secs(10);
        loop {
            if status.lock().unwrap().frames > 0 {
                break;
            }
            assert!(Instant::now() < deadline, "render never reported progress");
            thread::sleep(Duration::from_millis(5));
        }
        cancel.store(true, Ordering::Release);
        thread.join().unwrap();
        let status = status.lock().unwrap().clone();
        assert!(status.cancelled);
        assert!(status.frames > 0 && status.frames < status.total_frames);
        let root = Path::new(status.output_path.as_ref().unwrap());
        let manifest: ExportManifest =
            serde_json::from_reader(File::open(root.join("export.json")).unwrap()).unwrap();
        assert_eq!(manifest.state, ExportState::Cancelled);
        assert_eq!(
            manifest.parts.iter().map(|part| part.frames).sum::<u64>(),
            status.frames
        );
        for part in manifest.parts {
            let mut file = File::open(root.join(part.file)).unwrap();
            assert_eq!(
                wave::read_header(&mut file).unwrap(),
                (8_000, 2, part.frames)
            );
        }
    }

    #[test]
    fn controller_rejects_reentry_cancels_and_can_start_a_new_export() {
        let recording = TestSession::new(8, |_| [0.25, -0.25]);
        let exporter = Exporter::new();
        let barrier = Arc::new(Barrier::new(2));
        let worker_barrier = barrier.clone();
        let cancel = Arc::new(AtomicBool::new(false));
        let worker_cancel = cancel.clone();
        let status = exporter.status.clone();
        status.lock().unwrap().exporting = true;
        let thread = thread::spawn(move || {
            worker_barrier.wait();
            assert!(worker_cancel.load(Ordering::Acquire));
            finish_status(&status, Ok(ExportState::Cancelled));
        });
        *exporter.job.lock().unwrap() = Some(ExportJob { cancel, thread });
        assert!(exporter
            .start(recording.root.clone(), recording.mix.clone())
            .unwrap_err()
            .contains("already running"));
        assert!(exporter.cancel().unwrap().cancelling);
        barrier.wait();
        let previous = exporter.job.lock().unwrap().take().unwrap();
        previous.thread.join().unwrap();
        assert!(exporter.status().unwrap().cancelled);
        exporter
            .start(recording.root.clone(), recording.mix.clone())
            .unwrap();
        let result = wait(&exporter);
        assert!(result.complete, "{:?}", result.error);
        assert!(!result.cancelled);
        assert_eq!(result.frames, 8 + 16_000);
    }

    #[test]
    fn shutdown_cancels_and_joins_before_returning_and_is_repeat_safe() {
        let exporter = Exporter::new();
        let cancel = Arc::new(AtomicBool::new(false));
        let worker_cancel = cancel.clone();
        let status = exporter.status.clone();
        status.lock().unwrap().exporting = true;
        let thread = thread::spawn(move || {
            let deadline = Instant::now() + Duration::from_secs(10);
            while !worker_cancel.load(Ordering::Acquire) {
                assert!(
                    Instant::now() < deadline,
                    "shutdown did not request cancellation"
                );
                thread::yield_now();
            }
            finish_status(&status, Ok(ExportState::Cancelled));
        });
        *exporter.job.lock().unwrap() = Some(ExportJob { cancel, thread });
        exporter.shutdown().unwrap();
        assert!(exporter.job.lock().unwrap().is_none());
        let status = exporter.status().unwrap();
        assert!(status.cancelled);
        assert!(!status.exporting);
        exporter.shutdown().unwrap();
    }

    #[test]
    fn missing_tracks_report_a_worker_error_instead_of_remaining_busy() {
        let recording = TestSession::new(8, |_| [0.25, -0.25]);
        fs::remove_file(recording.root.join(session::track_name(1, 0))).unwrap();
        let exporter = Exporter::new();
        exporter
            .start(recording.root.clone(), recording.mix.clone())
            .unwrap();
        let result = wait(&exporter);
        assert!(!result.exporting);
        assert!(!result.complete);
        assert!(result
            .error
            .as_ref()
            .is_some_and(|error| error.contains("Missing recording track")));
    }

    #[test]
    fn export_tail_covers_enabled_reverb_decay_and_stays_bounded() {
        let mut mix = mix();
        mix.engine.reverb.decay_seconds = 3.0;
        assert_eq!(export_tail_frames(&mix, 48_000), 96_000);
        mix.engine.reverb.enabled = true;
        assert_eq!(export_tail_frames(&mix, 48_000), 168_000);
        mix.engine.reverb.decay_seconds = 0.2;
        assert_eq!(export_tail_frames(&mix, 48_000), 96_000);
        mix.engine.reverb.decay_seconds = f32::MAX;
        assert_eq!(export_tail_frames(&mix, 48_000), 408_000);
    }

    #[test]
    fn exports_render_isolated_delay_and_chorus_returns() {
        for delay in [true, false] {
            let recording = TestSession::new(1, |_| [0.5, 0.0]);
            let mut mix = recording.mix.clone();
            mix.engine.delay.enabled = delay;
            mix.engine.delay.bus_index = 0;
            mix.engine.delay.time_ms = 1000.0;
            mix.engine.delay.feedback = 0.65;
            mix.engine.chorus.enabled = !delay;
            mix.engine.chorus.bus_index = 0;
            mix.routing.channel_routes[0].to_master = false;
            mix.routing.channel_routes[1].to_master = false;
            mix.routing.buses[0].to_master = false;
            mix.routing.channel_routes[0].sends[0].enabled = true;
            mix.routing.channel_routes[0].sends[0].level = 1.0;
            let tail = export_tail_frames(&mix, 8000);
            let (status, manifest) = recording.export(mix, tail, wave::MAX_MONO_FRAMES / 2);
            let frames = read_output(&status, &manifest);
            assert_eq!(frames[0], [0.0, 0.0]);
            let audible = |frames: &[[f32; 2]]| frames.iter().flatten().any(|s| s.abs() > 0.00001);
            if delay {
                assert!(tail > 16000 && tail <= 19 * 8000);
                assert!(!audible(&frames[..8000]));
                assert!(audible(&frames[16000..]));
            } else {
                assert_eq!(tail, 16000);
                assert!(audible(&frames[..500]));
            }
        }
    }

    #[test]
    fn export_renders_the_shared_stereo_reverb_and_its_decay_tail() {
        let recording = TestSession::new(1, |_| [0.5, 0.0]);
        let mut mix = recording.mix.clone();
        mix.engine.reverb.enabled = true;
        mix.engine.reverb.bus_index = 0;
        mix.engine.reverb.decay_seconds = 3.0;
        mix.engine.reverb.return_gain_db = 0.0;
        mix.routing.channel_routes[0].to_master = false;
        mix.routing.channel_routes[1].to_master = false;
        mix.routing.buses[0].to_master = false;
        mix.routing.channel_routes[0].sends[0].enabled = true;
        mix.routing.channel_routes[0].sends[0].level = 1.0;
        let tail = export_tail_frames(&mix, 8_000);
        let (status, manifest) = recording.export(mix, tail, wave::MAX_MONO_FRAMES / 2);
        assert_eq!(tail, 28_000);
        let frames = read_output(&status, &manifest);
        assert_eq!(frames.len(), 28_001);
        // Only the effect return is routed to master, so the dry impulse must
        // not appear at frame zero. Delay lines have been primed with silence.
        assert_eq!(frames[0], [0.0, 0.0]);
        let energy = |frames: &[[f32; 2]]| {
            frames
                .iter()
                .map(|frame| frame[0] * frame[0] + frame[1] * frame[1])
                .sum::<f32>()
        };
        let early = energy(&frames[..8_000]);
        assert!(early > 0.000_01);
        assert!(energy(&frames[27_000..]) < early * 0.000_1);
        assert!(
            frames
                .iter()
                .map(|frame| (frame[0] - frame[1]).abs())
                .sum::<f32>()
                > 0.001
        );
        assert!(frames
            .iter()
            .all(|frame| frame.iter().all(|sample| sample.is_finite())));
    }

    fn wait(exporter: &Exporter) -> ExportStatus {
        let deadline = Instant::now() + Duration::from_secs(10);
        loop {
            let status = exporter.status().unwrap();
            if !status.exporting {
                return status;
            }
            assert!(Instant::now() < deadline, "export worker did not finish");
            thread::sleep(Duration::from_millis(5));
        }
    }
}
