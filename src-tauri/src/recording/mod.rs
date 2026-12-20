pub mod buffer;
pub mod export;
pub mod playback;
mod reader;
pub mod session;
pub mod wave;

use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use buffer::{RecordBuffer, BUFFER_FRAMES};
use session::{Segment, Session, SessionState, SessionSummary};
use wave::WaveWriter;

const WRITE_FRAMES: usize = 4096;
const CHECKPOINT_INTERVAL: Duration = Duration::from_secs(5);
const INPUT_TIMEOUT: Duration = Duration::from_secs(2);

#[derive(Clone, Debug, Default, Serialize)]
pub struct RecordingStatus {
    pub recording: bool,
    pub finishing: bool,
    pub session_path: Option<String>,
    pub name: Option<String>,
    pub sample_rate: u32,
    pub channels: usize,
    pub frames: u64,
    pub error: Option<String>,
    pub default_folder: String,
}

struct RecordJob {
    thread: JoinHandle<()>,
    path: PathBuf,
}

pub struct Recorder {
    pub buffer: Arc<RecordBuffer>,
    root: PathBuf,
    status: Arc<Mutex<RecordingStatus>>,
    job: Mutex<Option<RecordJob>>,
}

impl Recorder {
    pub fn new(root: PathBuf) -> Self {
        Self {
            buffer: Arc::new(RecordBuffer::new(BUFFER_FRAMES)),
            root,
            status: Arc::new(Mutex::new(RecordingStatus::default())),
            job: Mutex::new(None),
        }
    }

    pub fn status(&self) -> Result<RecordingStatus, String> {
        let mut status = self
            .status
            .lock()
            .map_err(|_| "Recording status unavailable.")?
            .clone();
        status.recording = self.buffer.active();
        status.frames = self.buffer.written_frames.load(Ordering::Acquire);
        status.default_folder = self.root.to_string_lossy().into_owned();
        let job = self
            .job
            .lock()
            .map_err(|_| "Recording worker unavailable.")?;
        status.finishing =
            !status.recording && job.as_ref().is_some_and(|job| !job.thread.is_finished());
        if status.error.is_none() {
            status.error = buffer::error_message(self.buffer.error()).map(str::to_string);
        }
        Ok(status)
    }

    pub fn start(
        &self,
        folder: Option<PathBuf>,
        mut session: Session,
    ) -> Result<RecordingStatus, String> {
        session.validate()?;
        if session.state != SessionState::Recording
            || session.segments.len() != 1
            || session.segments[0].frames != 0
            || session.error.is_some()
        {
            return Err("Start a new session to record; existing recordings cannot be overwritten or appended.".into());
        }
        let mut job = self
            .job
            .lock()
            .map_err(|_| "Recording worker unavailable.")?;
        if job.as_ref().is_some_and(|job| !job.thread.is_finished()) {
            return Err("A recording is already active or finishing.".into());
        }
        if let Some(previous) = job.take() {
            previous
                .thread
                .join()
                .map_err(|_| "The previous recording worker failed.")?;
        }
        let root = match folder.as_deref() {
            Some(folder) => {
                check_recording_folder(folder)?;
                folder
            }
            None => {
                std::fs::create_dir_all(&self.root)
                    .map_err(|error| format!("Cannot create default recordings folder: {error}"))?;
                &self.root
            }
        };
        let path = session::create_directory(root)?;
        let tracks = match open_tracks(&path, session.channels, session.sample_rate, 0) {
            Ok(tracks) => tracks,
            Err(error) => {
                session.state = SessionState::Failed;
                session.error = Some(error.clone());
                let _ = session::save(&path, &session);
                return Err(error);
            }
        };
        session::save(&path, &session)?;
        *self
            .status
            .lock()
            .map_err(|_| "Recording status unavailable.")? = RecordingStatus {
            recording: true,
            session_path: Some(path.to_string_lossy().into_owned()),
            name: Some(session.name.clone()),
            sample_rate: session.sample_rate,
            channels: session.channels,
            ..Default::default()
        };
        self.buffer.begin(session.channels, session.sample_rate);
        let buffer = self.buffer.clone();
        let status = self.status.clone();
        let worker_path = path.clone();
        let thread = thread::Builder::new()
            .name("mxyzptlk-recorder".into())
            .spawn(move || {
                record(buffer, status, worker_path, session, tracks, INPUT_TIMEOUT);
            })
            .map_err(|error| {
                self.buffer.fail(buffer::WRITE_FAILED);
                format!("Cannot start recording worker: {error}")
            })?;
        *job = Some(RecordJob { thread, path });
        drop(job);
        self.status()
    }

    pub fn stop(&self) -> Result<RecordingStatus, String> {
        let mut job = self
            .job
            .lock()
            .map_err(|_| "Recording worker unavailable.")?;
        self.buffer.stop();
        if let Some(job) = job.take() {
            job.thread.join().map_err(|_| {
                "Recording worker failed; recover the saved session before playback."
            })?;
        }
        drop(job);
        self.status()
    }

    pub fn list(&self, folder: Option<&Path>) -> Result<Vec<SessionSummary>, String> {
        let job = self
            .job
            .lock()
            .map_err(|_| "Recording worker unavailable.")?;
        let active = job
            .as_ref()
            .filter(|job| !job.thread.is_finished())
            .map(|job| job.path.clone());
        // Scanning a slow session drive must not hold up Stop/Start recording.
        drop(job);
        match folder {
            Some(root) => {
                check_recording_folder(root)?;
                session::list(root, active.as_deref())
            }
            None if !self
                .root
                .try_exists()
                .map_err(|e| format!("Cannot check recordings folder: {e}"))? =>
            {
                Ok(Vec::new())
            }
            None => session::list(&self.root, active.as_deref()),
        }
    }

    pub fn recover(&self, path: &Path) -> Result<SessionSummary, String> {
        let job = self
            .job
            .lock()
            .map_err(|_| "Recording worker unavailable.")?;
        if job.as_ref().is_some_and(|job| !job.thread.is_finished()) {
            return Err("Stop recording before recovering a session.".into());
        }
        Ok(session::recover(path)?.summary(path, false))
    }
}

// Never recreate a missing external volume or silently switch recording destinations.
fn check_recording_folder(root: &Path) -> Result<(), String> {
    match std::fs::metadata(root) {
        Ok(entry) if entry.is_dir() => Ok(()),
        Ok(_) => Err(format!("Recording folder {} is not a directory.", root.display())),
        Err(error) => Err(format!("Recording folder {} is unavailable. Reconnect the drive or choose an existing folder: {error}", root.display())),
    }
}

impl Drop for Recorder {
    fn drop(&mut self) {
        let _ = self.stop();
    }
}

fn open_tracks(
    path: &Path,
    channels: usize,
    sample_rate: u32,
    segment: usize,
) -> Result<Vec<WaveWriter>, String> {
    (0..channels)
        .map(|channel| {
            WaveWriter::create(
                &path.join(session::track_name(channel, segment)),
                sample_rate,
                1,
            )
            .map_err(|error| format!("Cannot create recording track {}: {error}", channel + 1))
        })
        .collect()
}

fn checkpoint(tracks: &mut [WaveWriter]) -> Result<(), String> {
    let mut error = None;
    for track in tracks {
        if let Err(failure) = track.checkpoint() {
            error.get_or_insert_with(|| failure.to_string());
        }
    }
    error.map_or(Ok(()), Err)
}

fn record(
    buffer: Arc<RecordBuffer>,
    status: Arc<Mutex<RecordingStatus>>,
    path: PathBuf,
    mut session: Session,
    mut tracks: Vec<WaveWriter>,
    input_timeout: Duration,
) {
    let mut frames = vec![0.0; WRITE_FRAMES * session.channels];
    let mut bytes = Vec::with_capacity(WRITE_FRAMES * 4);
    let mut next_checkpoint = Instant::now() + CHECKPOINT_INTERVAL;
    let mut last_input = Instant::now();
    let segment_limit = (session.sample_rate as u64 * 3600).min(wave::MAX_MONO_FRAMES);
    let mut error = None;

    while !buffer.finished() {
        let segment_frames = session.segments.last().unwrap().frames;
        let allowed = (segment_limit - segment_frames).min(WRITE_FRAMES as u64) as usize;
        if allowed == 0 {
            if let Err(failure) =
                checkpoint(&mut tracks).and_then(|_| session::save(&path, &session))
            {
                error = Some(failure);
                break;
            }
            let index = session.segments.len();
            match open_tracks(&path, session.channels, session.sample_rate, index) {
                Ok(next) => {
                    tracks = next;
                    session.segments.push(Segment { index, frames: 0 });
                }
                Err(failure) => {
                    error = Some(failure);
                    break;
                }
            }
            // Publish new filenames before audio is written to this segment.
            if let Err(failure) = session::save(&path, &session) {
                error = Some(failure);
                break;
            }
            continue;
        }
        let count = buffer.read(&mut frames[..allowed * session.channels], session.channels);
        if count == 0 {
            if buffer.active() && last_input.elapsed() >= input_timeout {
                buffer.fail(buffer::INPUT_LOST);
            }
            thread::sleep(Duration::from_millis(4));
            continue;
        }
        last_input = Instant::now();
        for (channel, track) in tracks.iter_mut().enumerate() {
            bytes.clear();
            for frame in frames[..count * session.channels].chunks_exact(session.channels) {
                bytes.extend_from_slice(&frame[channel].to_le_bytes());
            }
            if let Err(failure) = track.write_bytes(&bytes) {
                error = Some(failure.to_string());
                break;
            }
        }
        if error.is_some() {
            break;
        }
        session.segments.last_mut().unwrap().frames += count as u64;
        buffer
            .written_frames
            .store(session.frames(), Ordering::Release);
        if Instant::now() >= next_checkpoint {
            if let Err(failure) =
                checkpoint(&mut tracks).and_then(|_| session::save(&path, &session))
            {
                error = Some(failure);
                break;
            }
            next_checkpoint = Instant::now() + CHECKPOINT_INTERVAL;
        }
    }
    if error.is_some() {
        buffer.fail(buffer::WRITE_FAILED);
    }
    if let Err(failure) = checkpoint(&mut tracks) {
        error.get_or_insert(failure);
    }
    if error.is_none() {
        error = buffer::error_message(buffer.error()).map(str::to_string);
    }
    session.state = if error.is_some() {
        SessionState::Failed
    } else {
        SessionState::Complete
    };
    session.error = error.clone();
    if let Err(failure) = session::save(&path, &session) {
        error.get_or_insert(failure);
    }
    buffer.stop();
    if let Ok(mut status) = status.lock() {
        status.recording = false;
        status.error = error.clone();
    }
    if let Some(error) = error {
        tracing::error!(%error, path = %path.display(), "Recording ended with an error; live mixing remains independent");
    }
}

#[cfg(test)]
mod tests;
