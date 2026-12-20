use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

use serde::{Deserialize, Serialize};

use super::{buffer::MAX_CHANNELS, wave};
use crate::persistence::MixProfile;

static NEXT_SESSION: AtomicU64 = AtomicU64::new(0);
const MAX_METADATA_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SessionState {
    Recording,
    Complete,
    Failed,
    Interrupted,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Segment {
    pub index: usize,
    pub frames: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Session {
    pub version: u32,
    pub name: String,
    pub created_at_epoch_ms: u64,
    pub sample_rate: u32,
    pub channels: usize,
    pub input_device: String,
    pub track_names: Vec<String>,
    pub state: SessionState,
    pub error: Option<String>,
    pub segments: Vec<Segment>,
    pub mix: MixProfile,
}

#[derive(Clone, Debug, Serialize)]
pub struct SessionSummary {
    pub path: String,
    pub name: String,
    pub created_at_epoch_ms: u64,
    pub sample_rate: u32,
    pub channels: usize,
    pub frames: u64,
    pub state: SessionState,
    pub recovered: bool,
    pub error: Option<String>,
}

impl Session {
    pub fn frames(&self) -> u64 {
        self.segments.iter().map(|part| part.frames).sum()
    }

    pub fn summary(&self, path: &Path, active: bool) -> SessionSummary {
        SessionSummary {
            path: path.to_string_lossy().into_owned(),
            name: self.name.clone(),
            created_at_epoch_ms: self.created_at_epoch_ms,
            sample_rate: self.sample_rate,
            channels: self.channels,
            frames: self.frames(),
            state: if self.state == SessionState::Recording && !active {
                SessionState::Interrupted
            } else {
                self.state.clone()
            },
            recovered: self.state == SessionState::Interrupted,
            error: self.error.clone(),
        }
    }

    pub fn validate(&self) -> Result<(), String> {
        if self.version != 1 {
            return Err("This recording uses an unsupported session version.".into());
        }
        if !(1..=MAX_CHANNELS).contains(&self.channels)
            || !(8_000..=384_000).contains(&self.sample_rate)
        {
            return Err("Invalid recording channel count or sample rate.".into());
        }
        if self.track_names.len() != self.channels
            || self.segments.is_empty()
            || self.segments.len() > 10_000
        {
            return Err("Invalid recording track/segment metadata.".into());
        }
        for (index, segment) in self.segments.iter().enumerate() {
            if segment.index != index || segment.frames > wave::MAX_MONO_FRAMES {
                return Err("Invalid recording segment length or order.".into());
            }
        }
        Ok(())
    }
}

pub fn create_directory(root: &Path) -> Result<PathBuf, String> {
    for _ in 0..100 {
        let path = root.join(format!(
            "session-{}-{}",
            crate::persistence::now_epoch_ms(),
            NEXT_SESSION.fetch_add(1, Ordering::Relaxed)
        ));
        match fs::create_dir(&path) {
            Ok(()) => return Ok(path),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(format!("Cannot create recording session: {error}")),
        }
    }
    Err("Cannot choose a unique recording session folder.".into())
}

pub fn track_name(channel: usize, segment: usize) -> String {
    format!("track-{:02}-part-{:03}.wav", channel + 1, segment + 1)
}

pub fn track_path(root: &Path, channel: usize, segment: usize) -> Result<PathBuf, String> {
    let path = root.join(track_name(channel, segment));
    let canonical = path
        .canonicalize()
        .map_err(|error| format!("Missing recording track: {error}"))?;
    if canonical.parent()
        != Some(
            root.canonicalize()
                .map_err(|error| error.to_string())?
                .as_path(),
        )
    {
        return Err("Recording tracks must be inside their session folder.".into());
    }
    Ok(canonical)
}

pub fn save(root: &Path, session: &Session) -> Result<(), String> {
    session.validate()?;
    let path = root.join("session.json");
    let temporary = root.join(format!(
        "session-{}.tmp",
        NEXT_SESSION.fetch_add(1, Ordering::Relaxed)
    ));
    let bytes = serde_json::to_vec_pretty(session).map_err(|error| error.to_string())?;
    if bytes.len() as u64 > MAX_METADATA_BYTES {
        return Err("Recording metadata is too large.".into());
    }
    let result = (|| -> std::io::Result<()> {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
        fs::rename(&temporary, &path)?;
        #[cfg(unix)]
        File::open(root)?.sync_all()?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result.map_err(|error| format!("Cannot save recording session: {error}"))
}

pub fn load(root: &Path) -> Result<Session, String> {
    let file = File::open(root.join("session.json"))
        .map_err(|error| format!("Cannot open session: {error}"))?;
    if file.metadata().map_err(|error| error.to_string())?.len() > MAX_METADATA_BYTES {
        return Err("Recording metadata is too large.".into());
    }
    let mut bytes = Vec::new();
    file.take(MAX_METADATA_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| error.to_string())?;
    let session: Session = serde_json::from_slice(&bytes)
        .map_err(|error| format!("Invalid recording session: {error}"))?;
    session.validate()?;
    Ok(session)
}

/// Remix settings are separate from the immutable capture-time mixer snapshot.
pub fn save_mix(root: &Path, mix: &MixProfile) -> Result<(), String> {
    load(root)?;
    let bytes = serde_json::to_vec_pretty(mix).map_err(|error| error.to_string())?;
    if bytes.len() as u64 > MAX_METADATA_BYTES {
        return Err("Remix metadata is too large.".into());
    }
    let temporary = root.join(format!(
        "remix-{}.tmp",
        NEXT_SESSION.fetch_add(1, Ordering::Relaxed)
    ));
    let result = (|| -> std::io::Result<()> {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
        fs::rename(&temporary, root.join("remix.json"))?;
        #[cfg(unix)]
        File::open(root)?.sync_all()?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result.map_err(|error| format!("Cannot save remix: {error}"))
}

pub fn load_mix(root: &Path, session: &Session) -> Result<MixProfile, String> {
    let path = root.join("remix.json");
    let file = match File::open(path) {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Ok(session.mix.clone())
        }
        Err(error) => return Err(format!("Cannot open remix settings: {error}")),
    };
    if file.metadata().map_err(|error| error.to_string())?.len() > MAX_METADATA_BYTES {
        return Err("Remix metadata is too large.".into());
    }
    serde_json::from_reader(file.take(MAX_METADATA_BYTES + 1))
        .map_err(|error| format!("Cannot read remix settings: {error}"))
}

pub fn list(root: &Path, active: Option<&Path>) -> Result<Vec<SessionSummary>, String> {
    let mut sessions = Vec::new();
    for entry in fs::read_dir(root).map_err(|error| format!("Cannot list recordings: {error}"))? {
        let entry = entry.map_err(|error| error.to_string())?;
        if !entry
            .file_type()
            .map_err(|error| error.to_string())?
            .is_dir()
        {
            continue;
        }
        let path = entry.path();
        if !path.join("session.json").is_file() {
            continue;
        }
        match load(&path) {
            Ok(session) => sessions.push(session.summary(&path, active == Some(path.as_path()))),
            Err(error) => {
                tracing::warn!(path = %path.display(), %error, "Cannot read recording metadata")
            }
        }
    }
    sessions.sort_by_key(|session| std::cmp::Reverse(session.created_at_epoch_ms));
    Ok(sessions)
}

/// Recover the common aligned prefix, without truncating or deleting any audio.
pub fn recover(root: &Path) -> Result<Session, String> {
    let mut session = load(root)?;
    let already_recovered = session.state == SessionState::Interrupted;
    let mut mismatch = false;
    let mut prefix_ended = false;
    let mut tracks = Vec::new();
    // Validate every file before changing any headers or metadata. A misplaced
    // stereo/different-rate file is not a valid mono track of this recording.
    for segment in &mut session.segments {
        let mut minimum = u64::MAX;
        let mut maximum = 0;
        for channel in 0..session.channels {
            let path = track_path(root, channel, segment.index)?;
            let mut file = File::open(&path)
                .map_err(|error| format!("Cannot read recording track: {error}"))?;
            let (sample_rate, channels, frames) = wave::read_header(&mut file)
                .map_err(|error| format!("Cannot recover track: {error}"))?;
            if sample_rate != session.sample_rate || channels != 1 {
                return Err(
                    "A recording track does not match the session's sample rate or mono format."
                        .into(),
                );
            }
            minimum = minimum.min(frames);
            maximum = maximum.max(frames);
            tracks.push(path);
        }
        // A second recovery must not re-introduce later audio intentionally
        // excluded by an earlier continuous-prefix recovery.
        if already_recovered {
            minimum = minimum.min(segment.frames);
        }
        let incomplete = minimum != maximum || minimum < segment.frames;
        mismatch |= incomplete;
        segment.frames = if prefix_ended { 0 } else { minimum };
        // Do not splice a later segment onto an incomplete earlier one. All
        // original files remain available, but playback uses a continuous prefix.
        prefix_ended |= incomplete;
    }
    for path in tracks {
        wave::repair(&path).map_err(|error| format!("Cannot recover track: {error}"))?;
    }
    session.state = SessionState::Interrupted;
    session.error = Some(if mismatch {
        "Interrupted recording recovered. Some track data was incomplete; playback uses the continuous aligned prefix. Original audio files have not been shortened."
    } else {
        "Interrupted recording recovered. Audio after the interruption was not recorded."
    }.into());
    save(root, &session)?;
    Ok(session)
}
