use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::ops::Range;
use std::path::{Path, PathBuf};

use super::{
    session::{self, Session, SessionState},
    wave,
};

const BLOCK: usize = 1024;

/// Bounded, disk-thread-only reader for aligned source tracks. Every source
/// file is checked against the manifest before a session becomes playable.
pub(super) struct SessionReader {
    root: PathBuf,
    pub session: Session,
    tracks: Vec<File>,
    segment: usize,
    segment_start: u64,
    segment_starts: Vec<u64>,
    pub total_frames: u64,
    cache: Vec<f32>,
    bytes: Vec<u8>,
    cached: Range<u64>,
    file_position: Option<u64>,
    pub position: u64,
}

impl SessionReader {
    pub fn open(root: &Path) -> Result<Self, String> {
        let session = session::load(root)?;
        if matches!(
            session.state,
            SessionState::Recording | SessionState::Failed
        ) {
            return Err("Recover this interrupted recording before playback.".into());
        }
        for part in &session.segments {
            for channel in 0..session.channels {
                let mut file = File::open(session::track_path(root, channel, part.index)?)
                    .map_err(|error| error.to_string())?;
                let (rate, channels, frames) =
                    wave::read_header(&mut file).map_err(|error| error.to_string())?;
                if rate != session.sample_rate || channels != 1 || frames < part.frames {
                    return Err(
                        "A recording track does not match its session. Recover it before playback."
                            .into(),
                    );
                }
            }
        }
        let mut total_frames = 0_u64;
        let segment_starts = session
            .segments
            .iter()
            .map(|part| {
                let start = total_frames;
                total_frames += part.frames;
                start
            })
            .collect();
        let mut reader = Self {
            root: root.to_owned(),
            cache: vec![0.0; BLOCK * session.channels],
            bytes: vec![0; BLOCK * 4],
            cached: 0..0,
            file_position: None,
            session,
            tracks: Vec::new(),
            segment: 0,
            segment_start: 0,
            segment_starts,
            total_frames,
            position: 0,
        };
        reader.seek(0)?;
        Ok(reader)
    }

    pub fn seek(&mut self, frame: u64) -> Result<(), String> {
        if frame > self.total_frames {
            return Err("Seek position exceeds recording length.".into());
        }
        if frame < self.total_frames
            && (self.tracks.is_empty() || frame < self.segment_start || frame >= self.segment_end())
        {
            let segment = self.segment_starts.partition_point(|start| *start <= frame) - 1;
            // Open the whole set before replacing anything. A missing file must
            // not make the previous position unusable after a failed seek.
            let tracks = (0..self.session.channels)
                .map(|channel| {
                    File::open(session::track_path(&self.root, channel, segment)?).map_err(
                        |error| format!("Cannot open recording track {}: {error}", channel + 1),
                    )
                })
                .collect::<Result<Vec<_>, _>>()?;
            self.tracks = tracks;
            self.segment = segment;
            self.segment_start = self.segment_starts[segment];
            self.cached = 0..0;
            self.file_position = None;
        }
        self.position = frame;
        Ok(())
    }

    fn segment_end(&self) -> u64 {
        self.segment_start + self.session.segments[self.segment].frames
    }

    fn refill(&mut self) -> Result<(), String> {
        let start = self.position;
        self.seek(start)?;
        let count = (self.segment_end() - start).min(BLOCK as u64) as usize;
        let end = start + count as u64;
        let sequential = self.file_position.take() == Some(start);
        // Do not expose partially decoded / channel-misaligned data on a disk fault.
        self.cached = 0..0;
        let channels = self.session.channels;
        let bytes = &mut self.bytes[..count * 4];
        for (channel, track) in self.tracks.iter_mut().enumerate() {
            if !sequential {
                track
                    .seek(SeekFrom::Start(
                        wave::HEADER_SIZE + (start - self.segment_start) * 4,
                    ))
                    .map_err(|error| {
                        format!("Cannot seek recording track {}: {error}", channel + 1)
                    })?;
            }
            track
                .read_exact(bytes)
                .map_err(|error| format!("Cannot read recording track {}: {error}", channel + 1))?;
            for (index, bytes) in bytes.chunks_exact(4).enumerate() {
                let value = f32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
                self.cache[index * channels + channel] =
                    if value.is_finite() { value } else { 0.0 };
            }
        }
        self.file_position = Some(end);
        self.cached = start..end;
        Ok(())
    }

    pub fn read_frame(&mut self, frame: &mut [f32]) -> Result<bool, String> {
        if frame.len() != self.session.channels {
            return Err("Playback frame width does not match session.".into());
        }
        if self.position >= self.total_frames {
            return Ok(false);
        }
        if !self.cached.contains(&self.position) {
            self.refill()?;
        }
        let offset = (self.position - self.cached.start) as usize * frame.len();
        frame.copy_from_slice(&self.cache[offset..offset + frame.len()]);
        self.position += 1;
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::recording::playback::test_support::{sample, TestSession};

    #[test]
    fn reads_across_blocks_and_reuses_the_cache_after_short_seeks() {
        let recording = TestSession::new(&[BLOCK * 2 + 3, 0, BLOCK + 9]);
        let mut reader = SessionReader::open(&recording.root).unwrap();
        let mut frame = [0.0; 2];
        for index in 0..BLOCK * 3 + 12 {
            assert!(reader.read_frame(&mut frame).unwrap());
            assert_eq!(frame, [sample(index, 0), sample(index, 1)]);
            if index == BLOCK + 4 {
                reader.seek(BLOCK as u64).unwrap();
                for repeat in BLOCK..=index {
                    assert!(reader.read_frame(&mut frame).unwrap());
                    assert_eq!(frame, [sample(repeat, 0), sample(repeat, 1)]);
                }
                assert_eq!(reader.cached, BLOCK as u64..(BLOCK * 2) as u64);
            }
        }
        assert!(!reader.read_frame(&mut frame).unwrap());
    }

    #[test]
    fn truncated_track_never_exposes_a_partially_decoded_block() {
        let recording = TestSession::new(&[BLOCK + 1]);
        let mut reader = SessionReader::open(&recording.root).unwrap();
        let track = session::track_path(&recording.root, 1, 0).unwrap();
        std::fs::OpenOptions::new()
            .write(true)
            .open(track)
            .unwrap()
            .set_len(wave::HEADER_SIZE + BLOCK as u64 * 4)
            .unwrap();
        reader.seek(BLOCK as u64).unwrap();
        let mut frame = [10.0; 2];
        assert!(reader
            .read_frame(&mut frame)
            .unwrap_err()
            .contains("track 2"));
        assert_eq!(frame, [10.0; 2]);
        assert_eq!(reader.position, BLOCK as u64);
        reader.seek(0).unwrap();
        assert!(reader.read_frame(&mut frame).unwrap());
        assert_eq!(frame, [sample(0, 0), sample(0, 1)]);
    }
}
