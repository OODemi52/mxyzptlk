use super::*;
use crate::linking::LinkingSnapshot;
use crate::mute_groups::MuteGroupsSnapshot;
use crate::persistence::MixProfile;
use mxyzptlk_audio_engine::{
    EngineConfiguration, EngineParameters, EngineStateSnapshot, RoutingPlan,
};
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::sync::atomic::AtomicU64;
use std::sync::Barrier;

static NEXT_TEST: AtomicU64 = AtomicU64::new(0);

struct TestDirectory(PathBuf);

impl TestDirectory {
    fn new(label: &str) -> Self {
        let path = std::env::temp_dir().join(format!(
            "mxyzptlk-recording-{label}-{}-{}",
            std::process::id(),
            NEXT_TEST.fetch_add(1, Ordering::Relaxed),
        ));
        fs::create_dir(&path).expect("create test directory");
        Self(path)
    }
}

impl Drop for TestDirectory {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn fresh_session(channels: usize) -> Session {
    let config = EngineConfiguration {
        sample_rate: 48_000,
        block_size: 256,
        channel_count: channels,
        bus_count: 2,
    };
    Session {
        version: 1,
        name: "Sunday service".into(),
        created_at_epoch_ms: 1234,
        sample_rate: 48_000,
        channels,
        input_device: "X32 test input".into(),
        track_names: (0..channels)
            .map(|index| format!("Input {}", index + 1))
            .collect(),
        state: SessionState::Recording,
        error: None,
        segments: vec![Segment {
            index: 0,
            frames: 0,
        }],
        mix: MixProfile {
            engine: EngineStateSnapshot::from_params(config, &EngineParameters::new(channels, 2)),
            routing: RoutingPlan::new(channels, 2).snapshot(),
            linking: LinkingSnapshot::default(),
            mute_groups: MuteGroupsSnapshot::default(),
            updated_at_epoch_ms: 1234,
        },
    }
}

fn samples(path: &Path) -> Vec<f32> {
    let mut file = File::open(path).expect("open WAV");
    let (rate, channels, frames) = wave::read_header(&mut file).expect("read WAV header");
    assert_eq!(rate, 48_000);
    assert_eq!(channels, 1);
    (0..frames)
        .map(|_| {
            let mut bytes = [0; 4];
            file.read_exact(&mut bytes).expect("read sample");
            f32::from_le_bytes(bytes)
        })
        .collect()
}

fn write_interrupted_track(path: &Path, rate: u32, channels: u16, values: &[f32]) {
    let mut track = WaveWriter::create(path, rate, channels).expect("create track");
    let bytes: Vec<_> = values
        .iter()
        .flat_map(|value| value.to_le_bytes())
        .collect();
    track.write_bytes(&bytes).expect("write samples");
    // Drop flushes samples, but deliberately leaves lengths at the preceding
    // checkpoint, like a process interruption between metadata checkpoints.
    drop(track);
}

#[test]
fn missing_custom_drive_never_creates_a_replacement_or_falls_back() {
    let dir = TestDirectory::new("missing-drive");
    let default = dir.0.join("default");
    let custom = dir.0.join("missing-volume").join("services");
    let recorder = Recorder::new(default.clone());
    assert!(recorder.list(None).unwrap().is_empty());
    assert!(recorder
        .list(Some(&custom))
        .unwrap_err()
        .contains("Reconnect"));
    assert!(recorder
        .start(Some(custom.clone()), fresh_session(2))
        .unwrap_err()
        .contains("Reconnect"));
    assert!(!custom.parent().unwrap().exists());
    assert!(!default.exists());
    assert!(!recorder.status().unwrap().recording);
    assert!(recorder.start(None, fresh_session(2)).unwrap().recording);
    recorder.stop().unwrap();
    assert!(default.is_dir());
}

#[test]
fn records_all_32_tracks_with_exact_samples_and_shared_timeline() {
    let directory = TestDirectory::new("32-tracks");
    let recorder = Recorder::new(directory.0.clone());
    let mut session = fresh_session(32);
    session.track_names[0] = "Lead vocal".into();
    let status = recorder.start(None, session).expect("start recording");
    let path = PathBuf::from(status.session_path.expect("session path"));
    const FRAMES: usize = WRITE_FRAMES * 2 + 1;
    for index in 0..FRAMES {
        let frame: [f32; 32] = std::array::from_fn(|channel| index as f32 + channel as f32 / 64.0);
        recorder.buffer.push(&frame, 48_000);
    }
    let stopped = recorder.stop().expect("stop recording");
    assert!(!stopped.recording);
    assert!(!stopped.finishing);
    assert!(stopped.error.is_none(), "{:?}", stopped.error);
    assert_eq!(stopped.frames, FRAMES as u64);
    let saved = session::load(&path).expect("reopen recording");
    assert_eq!(saved.state, SessionState::Complete);
    assert_eq!(saved.frames(), FRAMES as u64);
    assert_eq!(saved.track_names[0], "Lead vocal");
    for channel in 0..32 {
        let actual = samples(&path.join(session::track_name(channel, 0)));
        let expected: Vec<_> = (0..FRAMES)
            .map(|index| index as f32 + channel as f32 / 64.0)
            .collect();
        assert_eq!(actual, expected, "track {}", channel + 1);
    }
    assert_eq!(recorder.list(None).expect("list sessions").len(), 1);
}

#[test]
fn non_finite_input_is_silent_but_finite_headroom_is_preserved() {
    let directory = TestDirectory::new("finite-audio");
    let recorder = Recorder::new(directory.0.clone());
    let status = recorder
        .start(None, fresh_session(2))
        .expect("start recording");
    let path = PathBuf::from(status.session_path.expect("session path"));
    for value in [f32::NAN, f32::INFINITY, f32::NEG_INFINITY, 2.5] {
        recorder.buffer.push(&[value, -value], 48_000);
    }
    recorder.stop().expect("stop recording");
    assert_eq!(
        samples(&path.join(session::track_name(0, 0))),
        [0.0, 0.0, 0.0, 2.5]
    );
    assert_eq!(
        samples(&path.join(session::track_name(1, 0))),
        [0.0, 0.0, 0.0, -2.5]
    );
}

#[test]
fn stop_during_capture_drains_an_aligned_prefix_and_restart_is_clean() {
    let directory = TestDirectory::new("stop-restart");
    let recorder = Recorder::new(directory.0.clone());
    let status = recorder
        .start(None, fresh_session(2))
        .expect("start recording");
    let first_path = PathBuf::from(status.session_path.expect("session path"));
    let producer = recorder.buffer.clone();
    let (ready_sender, ready_receiver) = std::sync::mpsc::channel();
    let producer = thread::spawn(move || {
        for index in 0..20_000 {
            producer.push(&[index as f32, -(index as f32)], 48_000);
            if index == 1023 {
                ready_sender.send(()).expect("report captured frames");
            }
        }
    });
    ready_receiver.recv().expect("initial frames");
    let stopped = recorder.stop().expect("stop during capture");
    producer.join().expect("producer");
    assert!(stopped.error.is_none(), "{:?}", stopped.error);
    assert!((1024..=20_000).contains(&stopped.frames));
    let left = samples(&first_path.join(session::track_name(0, 0)));
    let right = samples(&first_path.join(session::track_name(1, 0)));
    assert_eq!(left.len(), right.len());
    for (index, (left, right)) in left.iter().zip(right).enumerate() {
        assert_eq!(*left, index as f32);
        assert_eq!(right, -(index as f32));
    }

    let second = recorder
        .start(None, fresh_session(2))
        .expect("restart recording");
    let second_path = PathBuf::from(second.session_path.expect("second path"));
    assert_ne!(first_path, second_path);
    recorder.buffer.push(&[0.125, -0.25], 48_000);
    assert_eq!(recorder.stop().expect("stop second recording").frames, 1);
    assert_eq!(
        samples(&second_path.join(session::track_name(0, 0))),
        [0.125]
    );
    assert_eq!(
        samples(&second_path.join(session::track_name(1, 0))),
        [-0.25]
    );
}

#[test]
fn simultaneous_starts_create_only_one_recording() {
    let directory = TestDirectory::new("concurrent-start");
    let recorder = Recorder::new(directory.0.clone());
    let barrier = Barrier::new(3);
    thread::scope(|scope| {
        let first = scope.spawn(|| {
            barrier.wait();
            recorder.start(None, fresh_session(2))
        });
        let second = scope.spawn(|| {
            barrier.wait();
            recorder.start(None, fresh_session(2))
        });
        barrier.wait();
        let outcomes = [
            first.join().expect("first start"),
            second.join().expect("second start"),
        ];
        assert_eq!(outcomes.iter().filter(|result| result.is_ok()).count(), 1);
        assert_eq!(outcomes.iter().filter(|result| result.is_err()).count(), 1);
    });
    recorder.buffer.push(&[0.25, 0.5], 48_000);
    assert_eq!(recorder.stop().expect("stop recording").frames, 1);
    assert_eq!(recorder.list(None).expect("list sessions").len(), 1);
}

#[test]
fn invalid_destination_does_not_start_capture_or_modify_existing_files() {
    let directory = TestDirectory::new("disk-failure");
    let blocked = directory.0.join("existing-file");
    fs::write(&blocked, b"keep me").expect("create blocking file");
    let recorder = Recorder::new(directory.0.clone());
    assert!(recorder
        .start(Some(blocked.clone()), fresh_session(2))
        .is_err());
    assert!(!recorder.buffer.active());
    assert_eq!(fs::read(blocked).expect("existing file"), b"keep me");
    assert!(recorder.list(None).expect("list sessions").is_empty());
}

#[test]
fn existing_session_metadata_cannot_be_used_to_start_a_new_capture() {
    let directory = TestDirectory::new("fresh-only");
    let recorder = Recorder::new(directory.0.clone());
    let mut existing = fresh_session(2);
    existing.segments[0].frames = 10;
    assert!(recorder.start(None, existing).is_err());
    let mut complete = fresh_session(2);
    complete.state = SessionState::Complete;
    assert!(recorder.start(None, complete).is_err());
    assert!(!recorder.buffer.active());
    assert!(fs::read_dir(&directory.0)
        .expect("list directory")
        .next()
        .is_none());
}

#[test]
fn stalled_input_stops_recording_and_keeps_the_received_prefix() {
    let directory = TestDirectory::new("input-watchdog");
    let session = fresh_session(2);
    session::save(&directory.0, &session).expect("save session");
    let tracks = open_tracks(&directory.0, 2, 48_000, 0).expect("open tracks");
    let buffer = Arc::new(RecordBuffer::new(8));
    buffer.begin(2, 48_000);
    buffer.push(&[0.25, 0.5], 48_000);
    let status = Arc::new(Mutex::new(RecordingStatus::default()));
    record(
        buffer.clone(),
        status.clone(),
        directory.0.clone(),
        session,
        tracks,
        Duration::ZERO,
    );
    assert!(!buffer.active());
    assert_eq!(buffer.error(), buffer::INPUT_LOST);
    let saved = session::load(&directory.0).expect("reopen failed session");
    assert_eq!(saved.state, SessionState::Failed);
    assert_eq!(saved.frames(), 1);
    assert!(status.lock().expect("status").error.is_some());
    assert_eq!(
        samples(&directory.0.join(session::track_name(0, 0))),
        [0.25]
    );
}

#[test]
fn checkpoint_failure_is_reported_and_unequal_tracks_can_be_recovered() {
    let directory = TestDirectory::new("checkpoint-failure");
    let session = fresh_session(2);
    session::save(&directory.0, &session).expect("save session");
    let mut tracks = open_tracks(&directory.0, 2, 48_000, 0).expect("open tracks");
    tracks[1] = WaveWriter::read_only_for_test(&directory.0.join(session::track_name(1, 0)), 1)
        .expect("inject a file write failure");
    let buffer = Arc::new(RecordBuffer::new(8));
    buffer.begin(2, 48_000);
    buffer.push(&[0.25, 0.5], 48_000);
    buffer.stop();
    let status = Arc::new(Mutex::new(RecordingStatus::default()));
    record(
        buffer,
        status.clone(),
        directory.0.clone(),
        session,
        tracks,
        INPUT_TIMEOUT,
    );
    let failed = session::load(&directory.0).expect("reopen failed session");
    assert_eq!(failed.state, SessionState::Failed);
    assert!(failed.error.is_some());
    assert!(status.lock().expect("status").error.is_some());
    let recovered = session::recover(&directory.0).expect("recover aligned prefix");
    assert_eq!(recovered.frames(), 0);
    assert_eq!(
        samples(&directory.0.join(session::track_name(0, 0))),
        [0.25]
    );
}

#[test]
fn recovery_keeps_audio_bytes_and_uses_the_common_track_length() {
    let directory = TestDirectory::new("aligned-recovery");
    session::save(&directory.0, &fresh_session(2)).expect("save session");
    let first_path = directory.0.join(session::track_name(0, 0));
    let second_path = directory.0.join(session::track_name(1, 0));
    write_interrupted_track(&first_path, 48_000, 1, &[0.1, 0.2, 0.3, 0.4]);
    write_interrupted_track(&second_path, 48_000, 1, &[0.5, 0.6, 0.7]);
    let before = fs::read(&first_path).expect("original audio");
    let recovered = session::recover(&directory.0).expect("recover recording");
    assert_eq!(recovered.frames(), 3);
    assert_eq!(recovered.state, SessionState::Interrupted);
    let after = fs::read(&first_path).expect("recovered audio");
    assert_eq!(before.len(), after.len());
    assert_eq!(
        &before[wave::HEADER_SIZE as usize..],
        &after[wave::HEADER_SIZE as usize..]
    );
    assert_eq!(u32::from_le_bytes(after[54..58].try_into().unwrap()), 16);
}

#[test]
fn recovery_never_splices_a_later_segment_onto_an_incomplete_prefix() {
    let directory = TestDirectory::new("continuous-prefix");
    let mut session = fresh_session(2);
    session.segments = vec![
        Segment {
            index: 0,
            frames: 4,
        },
        Segment {
            index: 1,
            frames: 2,
        },
    ];
    session::save(&directory.0, &session).expect("save session");
    write_interrupted_track(
        &directory.0.join(session::track_name(0, 0)),
        48_000,
        1,
        &[1.0; 4],
    );
    write_interrupted_track(
        &directory.0.join(session::track_name(1, 0)),
        48_000,
        1,
        &[2.0; 3],
    );
    for channel in 0..2 {
        write_interrupted_track(
            &directory.0.join(session::track_name(channel, 1)),
            48_000,
            1,
            &[3.0; 2],
        );
    }
    let recovered = session::recover(&directory.0).expect("recover recording");
    assert_eq!(recovered.segments[0].frames, 3);
    assert_eq!(recovered.segments[1].frames, 0);
    assert_eq!(recovered.frames(), 3);
    assert_eq!(
        samples(&directory.0.join(session::track_name(0, 1))),
        [3.0; 2]
    );
}

#[test]
fn repeated_recovery_cannot_restore_audio_beyond_a_uniformly_shortened_prefix() {
    let directory = TestDirectory::new("repeat-recovery");
    let mut session = fresh_session(2);
    session.segments = vec![
        Segment {
            index: 0,
            frames: 4,
        },
        Segment {
            index: 1,
            frames: 2,
        },
    ];
    session::save(&directory.0, &session).expect("save session");
    for channel in 0..2 {
        write_interrupted_track(
            &directory.0.join(session::track_name(channel, 0)),
            48_000,
            1,
            &[1.0; 3],
        );
        write_interrupted_track(
            &directory.0.join(session::track_name(channel, 1)),
            48_000,
            1,
            &[2.0; 2],
        );
    }
    assert_eq!(
        session::recover(&directory.0)
            .expect("first recovery")
            .frames(),
        3
    );
    assert_eq!(
        session::recover(&directory.0)
            .expect("second recovery")
            .frames(),
        3
    );
    assert_eq!(
        samples(&directory.0.join(session::track_name(0, 1))),
        [2.0; 2]
    );
}

#[test]
fn recovery_preflights_track_formats_before_repairing_any_header() {
    for (rate, channels) in [(44_100, 1), (48_000, 2)] {
        let directory = TestDirectory::new("format-preflight");
        session::save(&directory.0, &fresh_session(2)).expect("save session");
        let first_path = directory.0.join(session::track_name(0, 0));
        write_interrupted_track(&first_path, 48_000, 1, &[0.25, 0.5]);
        write_interrupted_track(
            &directory.0.join(session::track_name(1, 0)),
            rate,
            channels,
            &[0.25, 0.5],
        );
        let before = fs::read(&first_path).expect("original header");
        assert!(session::recover(&directory.0).is_err());
        assert_eq!(fs::read(&first_path).expect("unchanged header"), before);
    }
}

#[test]
fn malformed_wave_layout_is_not_repaired() {
    let directory = TestDirectory::new("malformed-header");
    for (offset, bytes) in [
        (28, 1_u32.to_le_bytes().to_vec()),
        (32, 3_u16.to_le_bytes().to_vec()),
        (36, 2_u16.to_le_bytes().to_vec()),
        (42, 8_u32.to_le_bytes().to_vec()),
    ] {
        let path = directory.0.join(format!("bad-{offset}.wav"));
        write_interrupted_track(&path, 48_000, 1, &[0.5]);
        let mut file = OpenOptions::new()
            .write(true)
            .open(&path)
            .expect("open header");
        file.seek(SeekFrom::Start(offset)).expect("seek header");
        file.write_all(&bytes).expect("damage header");
        drop(file);
        let before = fs::read(&path).expect("damaged file");
        assert!(wave::repair(&path).is_err());
        assert_eq!(fs::read(&path).expect("unchanged file"), before);
    }
}

#[test]
fn record_buffer_rejects_invalid_formats_without_consuming_other_widths() {
    let buffer = RecordBuffer::new(2);
    buffer.begin(0, 48_000);
    assert!(!buffer.active());
    buffer.begin(buffer::MAX_CHANNELS + 1, 48_000);
    assert!(!buffer.active());
    buffer.begin(2, 48_000);
    buffer.push(&[0.25, 0.5], 48_000);
    let mut output = [0.0; 4];
    assert_eq!(buffer.read(&mut output, 0), 0);
    assert_eq!(buffer.read(&mut output, 1), 0);
    assert_eq!(buffer.read(&mut output, 2), 1);
    assert_eq!(&output[..2], &[0.25, 0.5]);
}
