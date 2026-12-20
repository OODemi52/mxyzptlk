pub mod input;
pub mod output;

use serde::{Deserialize, Serialize};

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
            if n == 0 {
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
    pub input_partial_samples: u64,
    pub input_stream_errors: u64,
    pub selected_output_device_id: Option<String>,
    pub output_sample_rate: Option<u32>,
    pub output_resampling_active: bool,
    pub output_status: AudioDeviceStatus,
    pub output_error: Option<String>,
    pub output_retry_attempt: u32,
    pub output_generation: u64,
    pub output_last_recovered_at_epoch_ms: Option<u64>,
    pub selected_monitor_device_id: Option<String>,
    pub monitor_sample_rate: Option<u32>,
    pub monitor_resampling_active: bool,
    pub monitor_status: AudioDeviceStatus,
    pub monitor_error: Option<String>,
    pub monitor_retry_attempt: u32,
    pub monitor_generation: u64,
    pub monitor_last_recovered_at_epoch_ms: Option<u64>,
    pub monitor_buffered_frames: usize,
    pub monitor_dropped_frames: u64,
    pub monitor_underflow_frames: u64,
}

impl AudioIoState {
    pub fn new(engine_sample_rate: u32) -> Self {
        Self {
            engine_sample_rate,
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
            input_partial_samples: 0,
            input_stream_errors: 0,
            selected_output_device_id: None,
            output_sample_rate: None,
            output_resampling_active: false,
            output_status: AudioDeviceStatus::Stopped,
            output_error: None,
            output_retry_attempt: 0,
            output_generation: 0,
            output_last_recovered_at_epoch_ms: None,
            selected_monitor_device_id: None,
            monitor_sample_rate: None,
            monitor_resampling_active: false,
            monitor_status: AudioDeviceStatus::Stopped,
            monitor_error: None,
            monitor_retry_attempt: 0,
            monitor_generation: 0,
            monitor_last_recovered_at_epoch_ms: None,
            monitor_buffered_frames: 0,
            monitor_dropped_frames: 0,
            monitor_underflow_frames: 0,
        }
    }
}
