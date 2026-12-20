//! Repeatable off-air check through the live FIFO, mixer, Program adapter,
//! independent Monitor clock and the final interleaved output conversion.
//! No devices are opened, and the tone is never played to the system.
use super::{write_output_frames, MonitorBridge, MonitorOutputAdapter, StereoOutputAdapter};
use mxyzptlk_audio_engine::io::{live_buffer_capacity, live_input_tap, LiveInputMetrics};
use mxyzptlk_audio_engine::{
    input_swap_channel, Engine, EngineConfiguration, InputFormat, InputSwap, SoloMode,
};
use std::sync::atomic::Ordering;
use std::sync::Arc;

const RATE: u32 = 48_000;
const FRAMES: usize = 480; // Ten milliseconds at the engine rate.
const LEVEL: f32 = 0.125;
const CENTER: f32 = LEVEL * std::f32::consts::FRAC_1_SQRT_2;

fn measure(samples: &[f32], peaks: &mut [f32; 2]) {
    for pair in samples.as_chunks::<2>().0 {
        for (peak, value) in peaks.iter_mut().zip(pair) {
            assert!(value.is_finite());
            *peak = peak.max(value.abs());
        }
    }
}

fn check(actual: [f32; 2], expected: [f32; 2]) {
    for (value, target) in actual.into_iter().zip(expected) {
        // Allow up to ~0.09 dB for phase and drift correction at the peak.
        assert!(
            (value - target).abs() <= (target * 0.01).max(0.000_01),
            "peak {actual:?} expected {expected:?}"
        );
    }
}

#[test]
fn stereo_level_pan_solo_and_monitor_isolation_with_mixed_device_rates() {
    for (program_rate, monitor_rate) in [(48_000, 48_000), (44_100, 48_000), (48_000, 44_100)] {
        let config = EngineConfiguration {
            sample_rate: RATE,
            block_size: 256,
            channel_count: 32,
            bus_count: 16,
        };
        let (controller, receiver) = input_swap_channel(config);
        let mut engine = Engine::new(config, receiver);
        let handle = engine.handle();
        let metrics = Arc::new(LiveInputMetrics::default());
        let (mut sink, source) = live_input_tap(
            InputFormat {
                sample_rate: RATE,
                channels: 32,
            },
            live_buffer_capacity(RATE),
            metrics.clone(),
        );
        controller
            .send(InputSwap::Set { swap_id: 1, source })
            .unwrap();
        let bridge = Arc::new(MonitorBridge::new(live_buffer_capacity(RATE)));
        let mut main = StereoOutputAdapter::new(RATE, program_rate, bridge.clone());
        let mut phones = MonitorOutputAdapter::new(RATE, monitor_rate, bridge.clone());
        bridge.set_enabled(true);
        let mut program = vec![0f32; 2 * (program_rate / 100) as usize];
        let mut monitor = vec![0f32; 2 * (monitor_rate / 100) as usize];
        let mut render = |program: &mut [f32], monitor: &mut [f32]| {
            bridge
                .program_period_frames
                .fetch_max(FRAMES, Ordering::Relaxed);
            engine.set_program_period_frames(FRAMES);
            write_output_frames(program, 2, || main.next_stereo_frame(&mut engine));
            phones.begin_period(monitor.len() / 2);
            write_output_frames(monitor, 2, || phones.next_stereo_frame());
        };
        render(&mut program, &mut monitor);
        let channel = handle.parameters.channel(0).unwrap();
        let headphone = handle.parameters.monitor();
        headphone.set_solo_mode(SoloMode::Pfl);
        let mut exercise = |expected_lr: [f32; 2], expected_phones: [f32; 2]| {
            let mut peaks = [[0.; 2]; 2];
            for period in 0..20 {
                let mut batch = sink.begin_batch(FRAMES).unwrap();
                let mut frame = [0.; 32];
                for i in 0..FRAMES {
                    frame[0] = LEVEL * (std::f32::consts::TAU * (i % 48) as f32 / 48.).sin();
                    assert!(batch.push_frame(&frame));
                }
                render(&mut program, &mut monitor);
                if period >= 14 {
                    measure(&program, &mut peaks[0]);
                    measure(&monitor, &mut peaks[1]);
                }
            }
            check(peaks[0], expected_lr);
            check(peaks[1], expected_phones);
        };
        exercise([CENTER; 2], [CENTER; 2]);
        channel.set_pan(-1.);
        exercise([LEVEL, 0.], [LEVEL, 0.]);
        channel.set_pan(1.);
        channel.set_solo(true);
        exercise([0., LEVEL], [CENTER; 2]);
        channel.set_gain_linear(0.5);
        headphone.set_gain_linear(0.25);
        exercise([0., LEVEL * 0.5], [CENTER * 0.25; 2]);
        channel.set_muted(true);
        exercise([0.; 2], [CENTER * 0.25; 2]);
        channel.set_muted(false);
        headphone.set_muted(true);
        exercise([0., LEVEL * 0.5], [0.; 2]);
        assert_eq!(metrics.snapshot().trimmed_frames, 0);
        assert_eq!(metrics.snapshot().underruns, 0);
        assert_eq!(bridge.diagnostics(), (0, 0));
    }
}
