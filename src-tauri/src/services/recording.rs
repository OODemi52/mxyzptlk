use mxyzptlk_audio_engine::{ChannelSource, InputFormat};
use std::path::{Path, PathBuf};

use super::persistence;
use crate::app_state::AppState;
use crate::audio_io::{AudioDeviceStatus, AudioIoState};
use crate::recording::{
    buffer::{INPUT_LOST, MAX_CHANNELS},
    session::{Segment, Session, SessionState, SessionSummary},
    RecordingStatus,
};

fn folder_path(folder: Option<String>) -> Result<Option<PathBuf>, String> {
    match folder.filter(|path| !path.trim().is_empty()) {
        Some(folder) => {
            let path = PathBuf::from(folder.trim());
            if !path.is_absolute() {
                return Err("Use an absolute path for the recordings folder.".into());
            }
            Ok(Some(path))
        }
        None => Ok(None),
    }
}

// Raw tracks come from the physical input callback, not the program output clock.
fn recording_input(audio: &AudioIoState) -> Result<(&str, InputFormat), String> {
    let device = audio
        .selected_input_device_id
        .as_deref()
        .filter(|id| !id.is_empty());
    let (AudioDeviceStatus::Running, Some(device)) = (audio.input_status, device) else {
        return Err("Select a running multichannel input before recording.".into());
    };
    let channels = audio
        .input_channels
        .filter(|n| (1..=MAX_CHANNELS).contains(n))
        .ok_or_else(|| format!("Recording supports 1–{MAX_CHANNELS} input channels."))?;
    let sample_rate = audio
        .input_sample_rate
        .filter(|rate| *rate > 0)
        .ok_or("Input sample rate is unavailable.")?;
    Ok((
        device,
        InputFormat {
            sample_rate,
            channels,
        },
    ))
}

pub fn start_recording(
    state: &AppState,
    name: String,
    folder: Option<String>,
) -> Result<RecordingStatus, String> {
    let _input = state
        .input_device_lock
        .lock()
        .map_err(|_| "Input selection unavailable.")?;
    if state.closing.load(std::sync::atomic::Ordering::Acquire) {
        return Err("The application is closing; recording cannot start.".into());
    }
    if state.playback.active() {
        return Err("Return to Live input before recording.".into());
    }
    if state.exporter.status()?.exporting {
        return Err("Wait for export to finish or cancel it before recording.".into());
    }
    let name = name.trim().to_owned();
    if name.is_empty() || name.chars().count() > 64 || name.chars().any(char::is_control) {
        return Err("Enter a recording name of 1–64 characters.".into());
    }
    let folder = folder_path(folder)?;
    let audio = state
        .audio_io_state
        .lock()
        .map_err(|_| "Audio state unavailable.")?
        .clone();
    let (device, input) = recording_input(&audio)?;
    let mix = persistence::capture_profile(state)?;
    let track_names = (0..input.channels)
        .map(|index| {
            let labels: Vec<_> = mix
                .routing
                .channel_sources
                .iter()
                .enumerate()
                .filter_map(|(channel, source)| {
                    if *source
                        != (ChannelSource::InputChannel {
                            channel_index: index,
                        })
                    {
                        return None;
                    }
                    mix.routing
                        .channel_routes
                        .get(channel)
                        .map(|route| route.name.trim())
                        .filter(|name| !name.is_empty())
                })
                .collect();
            if labels.is_empty() {
                format!("Input {}", index + 1)
            } else {
                labels.join(" / ")
            }
        })
        .collect();
    let session = Session {
        version: 1,
        name,
        created_at_epoch_ms: crate::persistence::now_epoch_ms(),
        sample_rate: input.sample_rate,
        channels: input.channels,
        input_device: device.to_owned(),
        track_names,
        state: SessionState::Recording,
        error: None,
        segments: vec![Segment {
            index: 0,
            frames: 0,
        }],
        mix,
    };
    state.recorder.start(folder, session)?;
    let current = state
        .audio_io_state
        .lock()
        .map_err(|_| "Audio state unavailable.")?;
    if current.input_status != AudioDeviceStatus::Running
        || current.input_generation != audio.input_generation
    {
        state.recorder.buffer.fail(INPUT_LOST);
    }
    state.recorder.status()
}

pub fn stop_recording(state: &AppState) -> Result<RecordingStatus, String> {
    let _input = state
        .input_device_lock
        .lock()
        .map_err(|_| "Input selection unavailable.")?;
    state.recorder.stop()
}

pub fn list_sessions(
    state: &AppState,
    folder: Option<String>,
) -> Result<Vec<SessionSummary>, String> {
    state.recorder.list(folder_path(folder)?.as_deref())
}

pub fn recover_session(state: &AppState, path: String) -> Result<SessionSummary, String> {
    let _input = state
        .input_device_lock
        .lock()
        .map_err(|_| "Input selection unavailable.")?;
    if state.playback.active() {
        return Err("Return to Live input before recovering a recording.".into());
    }
    let path = Path::new(&path);
    if !path.is_absolute() {
        return Err("Use an absolute recording session path.".into());
    }
    state.recorder.recover(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn raw_capture_uses_one_live_device_format_even_without_a_program_output() {
        let mut audio = AudioIoState::new(48_000);
        audio.input_status = AudioDeviceStatus::Running;
        audio.input_sample_rate = Some(44_100);
        audio.input_channels = Some(32);
        assert!(
            recording_input(&audio).is_err(),
            "playback is not a raw capture device"
        );
        audio.selected_input_device_id = Some("X32".into());
        let (id, format) = recording_input(&audio).unwrap();
        assert_eq!(
            (id, format.channels, format.sample_rate),
            ("X32", 32, 44_100)
        );
        audio.input_status = AudioDeviceStatus::Recovering;
        assert!(recording_input(&audio).is_err());
        audio.input_status = AudioDeviceStatus::Running;
        audio.input_channels = Some(MAX_CHANNELS + 1);
        assert!(recording_input(&audio).is_err());
    }
}
