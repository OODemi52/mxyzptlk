use crate::io::{FrameResampler, InputSource, LiveBufferLimits, LiveBufferSizer};
use crate::routing::ChannelSource;

const MIN_INTERNAL_FRAMES: usize = 8;
const DRIFT_TARGET_BLOCKS: usize = 4;
const DRIFT_CORRECTION_STRENGTH: f64 = 0.0025;
const DRIFT_SLEW: f64 = 0.05;

pub struct AdaptiveInputResampler {
    target_buffered_frames: usize,
    live_buffer: LiveBufferSizer,
    output_period: usize,
    live_primed: bool,
    recovery_total: usize,
    recovery_remaining: usize,
    ratio_scale: f64,
    resampler: FrameResampler,
    frame_scratch: Vec<f32>,
    meter_inputs: bool,
    input_peaks: Vec<f32>,
}

impl AdaptiveInputResampler {
    pub fn new(
        input_sample_rate: u32,
        output_sample_rate: u32,
        input_channels: usize,
        block_size: usize,
    ) -> Self {
        let input_channels = input_channels.max(1);
        let target_buffered_frames = (block_size.max(1) * DRIFT_TARGET_BLOCKS).max(32);
        let nominal_live_target = (target_buffered_frames * input_sample_rate.max(1) as usize)
            .div_ceil(output_sample_rate.max(1) as usize);

        Self {
            target_buffered_frames,
            live_buffer: LiveBufferSizer::new(nominal_live_target, output_sample_rate),
            output_period: block_size,
            live_primed: false,
            recovery_total: (output_sample_rate as usize / 200).max(1),
            recovery_remaining: 0,
            ratio_scale: 1.0,
            resampler: FrameResampler::new(input_channels, input_sample_rate, output_sample_rate),
            frame_scratch: vec![0.0; input_channels],
            meter_inputs: false,
            input_peaks: vec![0.0; input_channels],
        }
    }

    pub(crate) fn set_output_period(&mut self, frames: usize) {
        self.output_period = (frames as f64 * self.resampler.base_ratio()).ceil() as usize;
    }

    pub(crate) fn reset_live(&mut self) {
        self.live_buffer.reset();
        self.reset_filter();
    }

    fn reset_filter(&mut self) {
        self.resampler.reset();
        self.ratio_scale = 1.0;
        self.live_primed = false;
        self.recovery_remaining = self.recovery_total;
    }

    fn prime_live(
        &mut self,
        reader: &mut InputSource,
        limits: LiveBufferLimits,
        buffered: usize,
    ) -> bool {
        self.target_buffered_frames = limits.target;
        if reader.trim_live_backlog(limits, buffered) {
            self.reset_filter();
        }
        // The first hardware callback can arrive well after the stream opens.
        // Wait for the clock buffer instead of fabricating input samples.
        self.live_primed |= buffered >= limits.target;
        reader.report_live_queue(limits.target, self.live_primed);
        self.live_primed
    }

    pub(crate) fn meter_inputs(&mut self, enabled: bool) {
        self.meter_inputs = enabled;
        if enabled {
            self.input_peaks.fill(0.0);
        }
    }

    pub(crate) fn input_peaks(&self) -> &[f32] {
        &self.input_peaks
    }

    pub fn fill_channel_buffers(
        &mut self,
        reader: &mut InputSource,
        channel_buffers: &mut [Vec<f32>],
        channel_sources: &[ChannelSource],
        block_size: usize,
        channel_count: usize,
    ) {
        let output_channel_count = channel_buffers.len().min(channel_count);
        let playback = reader.is_playback();
        let copy_playback = playback && self.resampler.base_ratio() == 1.0;
        let limits = reader.live_limits(&mut self.live_buffer, self.output_period, block_size);
        if let Some((limits, buffered)) = limits {
            if !self.prime_live(reader, limits, buffered) {
                silence_from(channel_buffers, 0, block_size);
                return;
            }
        }

        let mut frame_index = 0;
        while frame_index < block_size {
            if playback && !reader.playing() {
                // Pausing retains the queue, interpolation phase and history.
                // Feeding silence through the resampler would move the playhead.
                self.frame_scratch.fill(0.0);
            } else if copy_playback {
                // A file has no independent device clock to track. At equal
                // rates preserve every source sample exactly, without resampler
                // lookahead or pitch changes caused by disk-reader queue depth.
                if !reader.pop_frame(&mut self.frame_scratch) {
                    self.frame_scratch.fill(0.0);
                }
            } else {
                if !playback {
                    self.update_ratio_scale(reader.buffered_frames());
                }
                let required = self.resampler.required_input_frames();
                self.top_up(reader, required.max(MIN_INTERNAL_FRAMES));
                if playback && !reader.playing() {
                    self.frame_scratch.fill(0.0);
                } else {
                    if let Some((limits, _)) = limits {
                        if self.resampler.buffered_frames() < required {
                            // Count one interruption, then wait for a full
                            // prime. Empty callbacks during recovery are quiet.
                            self.reset_filter();
                            reader.report_live_underrun();
                            reader.report_live_queue(limits.target, false);
                            silence_from(channel_buffers, frame_index, block_size);
                            return;
                        }
                    }
                    while self.resampler.buffered_frames() < required {
                        self.resampler.push_silence_frame();
                    }
                    let _ = self.resampler.output_frame(&mut self.frame_scratch);
                    if self.recovery_remaining > 0 {
                        let gain = (self.recovery_total - self.recovery_remaining) as f32
                            / self.recovery_total as f32;
                        self.recovery_remaining -= 1;
                        for sample in &mut self.frame_scratch {
                            *sample *= gain;
                        }
                    }
                }
            }
            // Measure the engine-rate input before patching. A physical input
            // remains visible even when no channel currently uses it.
            if self.meter_inputs {
                for (peak, sample) in self.input_peaks.iter_mut().zip(&self.frame_scratch) {
                    *peak = peak.max(sample.abs());
                }
            }
            for (channel_index, channel_buffer) in channel_buffers
                .iter_mut()
                .take(output_channel_count)
                .enumerate()
            {
                let source = channel_sources
                    .get(channel_index)
                    .copied()
                    .unwrap_or_else(|| ChannelSource::default_for_channel(channel_index));
                channel_buffer[frame_index] = source.sample_from_frame(&self.frame_scratch);
            }
            frame_index += 1;
        }

        silence_from(&mut channel_buffers[output_channel_count..], 0, block_size);
    }

    fn top_up(&mut self, reader: &mut InputSource, required: usize) {
        while self.resampler.buffered_frames() < required {
            if reader.pop_frame(&mut self.frame_scratch) {
                let _ = self.resampler.push_frame(&self.frame_scratch);
                continue;
            }
            break;
        }
    }

    fn update_ratio_scale(&mut self, buffered_frames: usize) {
        let target = self.target_buffered_frames.max(1) as f64;
        let error = (buffered_frames as f64 - target) / target;
        let desired_scale = (1.0 + error * DRIFT_CORRECTION_STRENGTH).clamp(0.995, 1.005);
        self.ratio_scale += (desired_scale - self.ratio_scale) * DRIFT_SLEW;
        self.resampler.set_ratio_scale(self.ratio_scale);
    }
}

fn silence_from(buffers: &mut [Vec<f32>], start: usize, block_size: usize) {
    for channel in buffers {
        let end = block_size.min(channel.len());
        channel[start.min(end)..end].fill(0.0);
    }
}

pub fn fill_channel_buffers(
    reader: Option<&mut InputSource>,
    resampler: Option<&mut AdaptiveInputResampler>,
    channel_buffers: &mut [Vec<f32>],
    channel_sources: &[ChannelSource],
    block_size: usize,
    channel_count: usize,
) {
    if let (Some(reader), Some(resampler)) = (reader, resampler) {
        resampler.fill_channel_buffers(
            reader,
            channel_buffers,
            channel_sources,
            block_size,
            channel_count,
        );
        return;
    }

    silence_from(channel_buffers, 0, block_size);
}

impl ChannelSource {
    fn sample_from_frame(&self, frame: &[f32]) -> f32 {
        match self {
            Self::Off => 0.0,
            Self::InputChannel { channel_index } => {
                frame.get(*channel_index).copied().unwrap_or(0.0)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{fill_channel_buffers, AdaptiveInputResampler};
    use crate::io::{input_tap, playback_tap, InputFormat};
    use crate::routing::ChannelSource;

    #[test]
    fn underflow_zero_fills_when_no_reader() {
        let mut channel_buffers = vec![vec![9.0; 2], vec![9.0; 2], vec![9.0; 2]];
        let channel_sources = vec![
            ChannelSource::default_for_channel(0),
            ChannelSource::default_for_channel(1),
            ChannelSource::default_for_channel(2),
        ];

        fill_channel_buffers(None, None, &mut channel_buffers, &channel_sources, 2, 3);

        assert_eq!(channel_buffers[0], vec![0.0, 0.0]);
        assert_eq!(channel_buffers[1], vec![0.0, 0.0]);
        assert_eq!(channel_buffers[2], vec![0.0, 0.0]);
    }

    #[test]
    fn equal_rate_live_resampler_preserves_dc_levels() {
        let format = InputFormat {
            sample_rate: 48_000,
            channels: 2,
        };
        let (mut sink, mut source) = input_tap(format, 128);
        for _ in 0..128 {
            assert!(sink.push_frame(&[0.5, -0.25]));
        }

        let mut channel_buffers = vec![vec![0.0; 2], vec![0.0; 2]];
        let mut resampler = AdaptiveInputResampler::new(48_000, 48_000, 2, 2);
        let channel_sources = vec![
            ChannelSource::default_for_channel(0),
            ChannelSource::default_for_channel(1),
        ];

        fill_channel_buffers(
            Some(&mut source),
            Some(&mut resampler),
            &mut channel_buffers,
            &channel_sources,
            2,
            2,
        );

        assert!((channel_buffers[0][0] - 0.5).abs() < 0.0001);
        assert!((channel_buffers[1][0] + 0.25).abs() < 0.0001);
    }

    #[test]
    fn channel_sources_allow_duplicate_and_off_assignments() {
        let format = InputFormat {
            sample_rate: 48_000,
            channels: 2,
        };
        let (mut sink, mut source) = input_tap(format, 128);
        for _ in 0..128 {
            assert!(sink.push_frame(&[0.5, -0.25]));
        }

        let mut channel_buffers = vec![vec![0.0; 2], vec![0.0; 2], vec![0.0; 2]];
        let mut resampler = AdaptiveInputResampler::new(48_000, 48_000, 2, 2);
        let channel_sources = vec![
            ChannelSource::InputChannel { channel_index: 1 },
            ChannelSource::InputChannel { channel_index: 1 },
            ChannelSource::Off,
        ];

        fill_channel_buffers(
            Some(&mut source),
            Some(&mut resampler),
            &mut channel_buffers,
            &channel_sources,
            2,
            3,
        );

        assert!((channel_buffers[0][0] + 0.25).abs() < 0.0001);
        assert!((channel_buffers[1][0] + 0.25).abs() < 0.0001);
        assert_eq!(channel_buffers[2][0], 0.0);
    }

    #[test]
    fn equal_rate_playback_preserves_every_frame_of_all_32_tracks() {
        const CHANNELS: usize = 32;
        const FRAMES: usize = 32_768;
        const BLOCK: usize = 128;
        let format = InputFormat {
            sample_rate: 48_000,
            channels: CHANNELS,
        };
        let (mut sink, mut source, clock) = playback_tap(format, FRAMES);
        let mut frame = [0.0; CHANNELS];
        for index in 0..FRAMES {
            for (channel, sample) in frame.iter_mut().enumerate() {
                *sample = index as f32 + channel as f32 / CHANNELS as f32;
            }
            assert!(sink.push_frame(&frame));
        }
        let mut converter = AdaptiveInputResampler::new(48_000, 48_000, CHANNELS, BLOCK);
        let routing: Vec<_> = (0..CHANNELS)
            .map(ChannelSource::default_for_channel)
            .collect();
        let mut buffers = vec![vec![0.0; BLOCK]; CHANNELS];
        clock.set_playing(true);

        for block in 0..FRAMES / BLOCK {
            converter.fill_channel_buffers(&mut source, &mut buffers, &routing, BLOCK, CHANNELS);
            for (channel, buffer) in buffers.iter().enumerate() {
                for (offset, sample) in buffer.iter().enumerate() {
                    let expected =
                        (block * BLOCK + offset) as f32 + channel as f32 / CHANNELS as f32;
                    assert_eq!(*sample, expected);
                }
            }
            assert_eq!(clock.consumed_frames(), ((block + 1) * BLOCK) as u64);
        }
        assert_eq!(source.buffered_frames(), 0);
        assert_eq!(clock.underflow_frames(), 0);
    }

    #[test]
    fn playback_speed_and_samples_do_not_depend_on_queue_depth() {
        const BLOCK: usize = 128;
        for source_rate in [44_100, 48_000, 96_000] {
            let format = InputFormat {
                sample_rate: source_rate,
                channels: 1,
            };
            let (mut shallow_sink, mut shallow, shallow_clock) = playback_tap(format, 512);
            let (mut deep_sink, mut deep, deep_clock) = playback_tap(format, 16_384);
            let value = |index: usize| (index as f32 * 0.03).sin() * 0.5;
            for index in 0..16_384 {
                assert!(deep_sink.push_frame(&[value(index)]));
            }
            let mut shallow_index = 0;
            let mut shallow_converter = AdaptiveInputResampler::new(source_rate, 48_000, 1, BLOCK);
            let mut deep_converter = AdaptiveInputResampler::new(source_rate, 48_000, 1, BLOCK);
            let routing = [ChannelSource::default_for_channel(0)];
            let mut shallow_buffers = vec![vec![0.0; BLOCK]];
            let mut deep_buffers = vec![vec![0.0; BLOCK]];
            shallow_clock.set_playing(true);
            deep_clock.set_playing(true);

            for _ in 0..16 {
                while shallow_sink.push_frame(&[value(shallow_index)]) {
                    shallow_index += 1;
                }
                shallow_converter.fill_channel_buffers(
                    &mut shallow,
                    &mut shallow_buffers,
                    &routing,
                    BLOCK,
                    1,
                );
                deep_converter.fill_channel_buffers(
                    &mut deep,
                    &mut deep_buffers,
                    &routing,
                    BLOCK,
                    1,
                );
                assert_eq!(shallow_buffers, deep_buffers, "source rate {source_rate}");
                assert_eq!(
                    shallow_clock.consumed_frames(),
                    deep_clock.consumed_frames()
                );
            }
            assert_eq!(shallow_clock.underflow_frames(), 0);
            assert_eq!(deep_clock.underflow_frames(), 0);
        }
    }

    #[test]
    fn pausing_playback_preserves_queue_and_resampler_history() {
        const BLOCK: usize = 64;
        for source_rate in [44_100, 48_000] {
            let format = InputFormat {
                sample_rate: source_rate,
                channels: 1,
            };
            let (mut continuous_sink, mut continuous, continuous_clock) =
                playback_tap(format, 1_024);
            let (mut paused_sink, mut paused, paused_clock) = playback_tap(format, 1_024);
            for index in 0..1_024 {
                let sample = (index as f32 * 0.03).sin() * 0.5;
                assert!(continuous_sink.push_frame(&[sample]));
                assert!(paused_sink.push_frame(&[sample]));
            }
            let mut continuous_converter =
                AdaptiveInputResampler::new(source_rate, 48_000, 1, BLOCK);
            let mut paused_converter = AdaptiveInputResampler::new(source_rate, 48_000, 1, BLOCK);
            let routing = [ChannelSource::default_for_channel(0)];
            let mut continuous_buffers = vec![vec![0.0; BLOCK]];
            let mut paused_buffers = vec![vec![0.0; BLOCK]];
            continuous_clock.set_playing(true);
            paused_clock.set_playing(true);
            continuous_converter.fill_channel_buffers(
                &mut continuous,
                &mut continuous_buffers,
                &routing,
                BLOCK,
                1,
            );
            paused_converter.fill_channel_buffers(
                &mut paused,
                &mut paused_buffers,
                &routing,
                BLOCK,
                1,
            );
            assert_eq!(continuous_buffers, paused_buffers);

            paused_clock.set_playing(false);
            let consumed = paused_clock.consumed_frames();
            let queued = paused.buffered_frames();
            for _ in 0..8 {
                paused_converter.fill_channel_buffers(
                    &mut paused,
                    &mut paused_buffers,
                    &routing,
                    BLOCK,
                    1,
                );
                assert!(paused_buffers[0].iter().all(|sample| *sample == 0.0));
            }
            assert_eq!(paused_clock.consumed_frames(), consumed);
            assert_eq!(paused.buffered_frames(), queued);
            assert_eq!(paused_clock.underflow_frames(), 0);

            paused_clock.set_playing(true);
            continuous_converter.fill_channel_buffers(
                &mut continuous,
                &mut continuous_buffers,
                &routing,
                BLOCK,
                1,
            );
            paused_converter.fill_channel_buffers(
                &mut paused,
                &mut paused_buffers,
                &routing,
                BLOCK,
                1,
            );
            assert_eq!(continuous_buffers, paused_buffers);
            assert_eq!(
                continuous_clock.consumed_frames(),
                paused_clock.consumed_frames()
            );
        }
    }

    #[test]
    fn playing_without_frames_outputs_silence_and_counts_underflows() {
        let format = InputFormat {
            sample_rate: 48_000,
            channels: 1,
        };
        let (mut sink, mut source, clock) = playback_tap(format, 8);
        assert!(sink.push_frame(&[0.25]));
        let mut converter = AdaptiveInputResampler::new(48_000, 48_000, 1, 8);
        let mut buffers = vec![vec![9.0; 8]];
        clock.set_playing(true);
        converter.fill_channel_buffers(
            &mut source,
            &mut buffers,
            &[ChannelSource::default_for_channel(0)],
            8,
            1,
        );
        assert_eq!(buffers[0], [0.25, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]);
        assert_eq!(clock.consumed_frames(), 1);
        assert_eq!(clock.underflow_frames(), 7);
        clock.set_playing(false);
        converter.fill_channel_buffers(
            &mut source,
            &mut buffers,
            &[ChannelSource::default_for_channel(0)],
            8,
            1,
        );
        assert_eq!(clock.underflow_frames(), 7);
    }
}
