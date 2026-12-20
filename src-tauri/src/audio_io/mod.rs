pub mod input;
pub mod output;
mod watch;

use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicU64, Ordering};

// CoreAudio reports overloads even when a stream remains usable. Dismantling
// it here would turn one missed deadline into a much longer interruption.
fn requires_rebuild(kind: cpal::ErrorKind, overloads: &AtomicU64) -> bool {
    match kind {
        cpal::ErrorKind::Xrun => {
            overloads.fetch_add(1, Ordering::Relaxed);
            false
        }
        cpal::ErrorKind::RealtimeDenied => false,
        _ => true,
    }
}

// CoreAudio may change the device clock to the requested rate. Prefer the
// existing clock on a shared interface (including its other direction).
// Engine-side conversion handles the mismatch without retuning the desk.
fn preferred_rate(default: Option<&cpal::SupportedStreamConfig>, engine_rate: u32) -> u32 {
    default
        .filter(|config| config.channels() > 0)
        .map(|config| config.sample_rate())
        .filter(|rate| *rate > 0)
        .unwrap_or(engine_rate)
}

fn usable_default(config: &cpal::SupportedStreamConfig) -> bool {
    config.channels() > 0
        && config.sample_rate() > 0
        && format_rank(config.sample_format()).is_some()
}

fn choose_stream_config(
    configs: impl IntoIterator<Item = cpal::SupportedStreamConfigRange>,
    preferred_width: std::ops::RangeInclusive<u16>,
    rate: u32,
) -> Option<cpal::SupportedStreamConfig> {
    // Resampling can fix a rate mismatch, but cannot recover missing channels.
    let channels = *preferred_width.start();
    configs
        .into_iter()
        .filter_map(|range| {
            let rank = format_rank(range.sample_format())?;
            let n = range.channels();
            if n == 0
                || range.max_sample_rate() == 0
                || range.min_sample_rate() > range.max_sample_rate()
            {
                return None;
            }
            let hz = rate.clamp(range.min_sample_rate(), range.max_sample_rate());
            Some((
                (
                    channels.saturating_sub(n),
                    n > *preferred_width.end(),
                    hz.abs_diff(rate),
                    n.saturating_sub(channels),
                    rank,
                ),
                range.with_sample_rate(hz),
            ))
        })
        .min_by_key(|(key, _)| *key)
        .map(|(_, config)| config)
}

// Keep these choices in sync with the typed CPAL input, program and monitor callbacks.
fn format_rank(format: cpal::SampleFormat) -> Option<u8> {
    use cpal::SampleFormat::*;
    Some(match format {
        F32 => 0,
        I32 => 1,
        I24 => 2,
        U24 => 3,
        I16 => 4,
        U16 => 5,
        _ => return None,
    })
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AudioDeviceStatus {
    #[default]
    Stopped,
    Starting,
    Running,
    Recovering,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AudioIoState {
    pub engine_sample_rate: u32,
    pub snapshot_sequence: u64,
    #[serde(default)]
    pub startup_warning: Option<String>,
    pub selected_input_device_id: Option<String>,
    pub input_sample_rate: Option<u32>,
    pub input_channels: Option<usize>,
    pub input_resampling_active: bool,
    pub input_status: AudioDeviceStatus,
    pub input_error: Option<String>,
    pub input_retry_attempt: u32,
    pub input_generation: u64,
    pub input_last_recovered_at_epoch_ms: Option<u64>,
    pub input_dropped_frames: u64,
    pub input_buffered_frames: usize,
    pub input_target_frames: usize,
    pub input_primed: bool,
    pub input_underruns: u64,
    pub input_partial_samples: u64,
    pub input_overloads: u64,
    pub input_stream_errors: u64,
    pub selected_output_device_id: Option<String>,
    pub output_sample_rate: Option<u32>,
    pub output_channels: Option<usize>,
    pub output_resampling_active: bool,
    pub output_status: AudioDeviceStatus,
    pub output_error: Option<String>,
    pub output_retry_attempt: u32,
    pub output_generation: u64,
    pub output_last_recovered_at_epoch_ms: Option<u64>,
    pub output_overloads: u64,
    pub output_stream_errors: u64,
    pub selected_monitor_device_id: Option<String>,
    pub monitor_sample_rate: Option<u32>,
    pub monitor_channels: Option<usize>,
    pub monitor_resampling_active: bool,
    pub monitor_status: AudioDeviceStatus,
    pub monitor_error: Option<String>,
    pub monitor_retry_attempt: u32,
    pub monitor_generation: u64,
    pub monitor_last_recovered_at_epoch_ms: Option<u64>,
    pub monitor_buffered_frames: usize,
    pub monitor_target_frames: usize,
    pub monitor_primed: bool,
    pub monitor_overloads: u64,
    pub monitor_stream_errors: u64,
    pub monitor_dropped_frames: u64,
    pub monitor_underflow_frames: u64,
}

impl AudioIoState {
    pub fn new(engine_sample_rate: u32) -> Self {
        Self {
            engine_sample_rate,
            snapshot_sequence: 0,
            startup_warning: None,
            selected_input_device_id: None,
            input_sample_rate: None,
            input_channels: None,
            input_resampling_active: false,
            input_status: AudioDeviceStatus::Stopped,
            input_error: None,
            input_retry_attempt: 0,
            input_generation: 0,
            input_last_recovered_at_epoch_ms: None,
            input_dropped_frames: 0,
            input_buffered_frames: 0,
            input_target_frames: 0,
            input_primed: false,
            input_underruns: 0,
            input_partial_samples: 0,
            input_overloads: 0,
            input_stream_errors: 0,
            selected_output_device_id: None,
            output_sample_rate: None,
            output_channels: None,
            output_resampling_active: false,
            output_status: AudioDeviceStatus::Stopped,
            output_error: None,
            output_retry_attempt: 0,
            output_generation: 0,
            output_last_recovered_at_epoch_ms: None,
            output_overloads: 0,
            output_stream_errors: 0,
            selected_monitor_device_id: None,
            monitor_sample_rate: None,
            monitor_channels: None,
            monitor_resampling_active: false,
            monitor_status: AudioDeviceStatus::Stopped,
            monitor_error: None,
            monitor_retry_attempt: 0,
            monitor_generation: 0,
            monitor_last_recovered_at_epoch_ms: None,
            monitor_buffered_frames: 0,
            monitor_target_frames: 0,
            monitor_primed: false,
            monitor_overloads: 0,
            monitor_stream_errors: 0,
            monitor_dropped_frames: 0,
            monitor_underflow_frames: 0,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use cpal::ErrorKind;

    #[test]
    fn prefers_the_active_device_clock_without_losing_input_channels() {
        use cpal::{
            SampleFormat, SupportedBufferSize, SupportedStreamConfig, SupportedStreamConfigRange,
        };
        let config = |rate| {
            SupportedStreamConfig::new(2, rate, SupportedBufferSize::Unknown, SampleFormat::F32)
        };
        let clock = preferred_rate(Some(&config(44_100)), 48_000);
        assert_eq!(clock, 44_100);
        assert_eq!(preferred_rate(None, 48_000), 48_000);
        assert_eq!(preferred_rate(Some(&config(0)), 48_000), 48_000);
        let range = |n| {
            SupportedStreamConfigRange::new(
                n,
                44_100,
                96_000,
                SupportedBufferSize::Unknown,
                SampleFormat::F32,
            )
        };
        let input = choose_stream_config([range(2), range(32)], 32..=64, clock).unwrap();
        assert_eq!((input.channels(), input.sample_rate()), (32, 44_100));
        let output = choose_stream_config([range(1), range(2)], 2..=u16::MAX, clock).unwrap();
        assert_eq!((output.channels(), output.sample_rate()), (2, 44_100));
    }

    #[test]
    fn overloads_are_counted_without_retiring_a_healthy_device() {
        let count = AtomicU64::new(0);
        for _ in 0..3 {
            assert!(!requires_rebuild(ErrorKind::Xrun, &count));
        }
        assert!(!requires_rebuild(ErrorKind::RealtimeDenied, &count));
        for kind in [
            ErrorKind::DeviceChanged,
            ErrorKind::DeviceNotAvailable,
            ErrorKind::StreamInvalidated,
            ErrorKind::BackendError,
        ] {
            assert!(requires_rebuild(kind, &count));
        }
        assert_eq!(count.load(Ordering::Relaxed), 3);
    }
}
