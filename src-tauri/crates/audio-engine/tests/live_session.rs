//! Accelerated, deterministic endurance run. No devices, file writer or webview.
//! MXYZPTLK_SOAK_MINUTES=480 cargo test --release -p mxyzptlk_audio_engine \
//!   --test live_session -- --ignored --nocapture
use mxyzptlk_audio_engine::io::{live_buffer_capacity, live_input_tap, LiveInputMetrics};
use mxyzptlk_audio_engine::signal::details::{MeterDetails, MeterView};
use mxyzptlk_audio_engine::{
    input_swap_channel, BusId, ChorusSnapshot, DelaySnapshot, Engine, EngineConfiguration,
    EngineHandle, InputFormat, InputSwap, ReverbSnapshot, RtaTargetKind,
};
use std::sync::Arc;
use std::time::Instant;

const BLOCK: usize = 256;
const RATE: u32 = 48_000;
const INPUTS: usize = 32;
const BLOCKS_PER_MINUTE: usize = RATE as usize * 60 / BLOCK;

fn setup(handle: &EngineHandle) {
    let mut routing = handle.routing.write().unwrap();
    for bus in [13, 14, 15].map(BusId) {
        routing.set_bus_to_master(bus, false).unwrap();
        for ch in 0..INPUTS {
            routing.set_send_enabled(ch, bus, true).unwrap();
            routing.set_send_level(ch, bus, 0.18).unwrap();
        }
    }
    for (index, channel) in handle.parameters.channels().iter().enumerate() {
        channel.set_pan((index % 5) as f32 * 0.25 - 0.5);
        if index < 16 {
            channel.compressor().set_enabled(true);
            channel.compressor().set_threshold_db(-35.0);
            let band = channel.eq_band(1).unwrap();
            band.set_gain_db(-3.0);
            band.set_enabled(true);
        }
        if index < 8 {
            channel.expander().set_enabled(true);
            channel.expander().set_threshold_db(-45.0);
        }
    }
    handle.parameters.reverb().apply(&ReverbSnapshot {
        enabled: true,
        ..Default::default()
    });
    handle.parameters.delay().apply(&DelaySnapshot {
        enabled: true,
        ..Default::default()
    });
    handle.parameters.chorus().apply(&ChorusSnapshot {
        enabled: true,
        ..Default::default()
    });
    handle.signal_state.rta.set_target(RtaTargetKind::Master, 0);
}

fn tones(amplitude: f32) -> Vec<[f32; INPUTS]> {
    (0..BLOCK)
        .map(|t| {
            std::array::from_fn(|ch| {
                let phase = ((ch + 1) * t) as f32 / BLOCK as f32;
                (phase * std::f32::consts::TAU).sin() * amplitude
            })
        })
        .collect()
}

#[test]
#[ignore = "optional endurance run, use release mode"]
fn live_session() {
    let minutes: usize = std::env::var("MXYZPTLK_SOAK_MINUTES")
        .unwrap_or_else(|_| "2".into())
        .parse()
        .expect("expected a whole number of minutes");
    assert!(minutes > 0);
    let config = EngineConfiguration {
        sample_rate: RATE,
        block_size: BLOCK,
        channel_count: INPUTS,
        bus_count: 16,
    };
    let (controller, receiver) = input_swap_channel(config);
    let mut engine = Engine::new(config, receiver);
    let metrics = Arc::new(LiveInputMetrics::default());
    let (mut sink, source) = live_input_tap(
        InputFormat {
            sample_rate: RATE,
            channels: INPUTS,
        },
        live_buffer_capacity(RATE),
        metrics.clone(),
    );
    controller
        .send(InputSwap::Set { swap_id: 1, source })
        .unwrap();
    let handle = engine.handle();
    setup(&handle);
    engine.set_program_period_frames(BLOCK);
    for _ in 0..BLOCK {
        assert_eq!(engine.next_output_frame().program, [0.0; 2]);
    }
    let steady = tones(0.025);
    let loud = tones(0.25);
    let ceiling = 10.0_f32.powf(-1.0 / 20.0);
    let start = Instant::now();
    let mut cursor = 0;
    for minute in 1..=minutes {
        let mut peaks = [0.0_f32; 4];
        let mut wet = [0.0_f32; 3];
        let mut limited = false;
        let mut io_active = false;
        let mut poll_frames = 0;
        let mut polls = 0;
        for block in 0..BLOCKS_PER_MINUTE {
            if block % 375 == 0 {
                let strip = &handle.parameters.channels()[block / 375 % INPUTS];
                strip.set_gain_linear(if (block / 375 + minute) % 2 == 0 {
                    0.5
                } else {
                    1.0
                });
                strip.set_pan(if minute % 2 == 0 { 0.25 } else { -0.25 });
                handle.signal_state.details.set_view(if block % 750 == 0 {
                    MeterView::Fx
                } else {
                    MeterView::Io
                });
            }
            let frames = if block % 1_875 < 24 { &loud } else { &steady };
            {
                // Let input run ~61 ppm faster or slower, changing sign every minute.
                let input_frames = match (block % 64, minute % 2) {
                    (0, 0) => BLOCK + 1,
                    (0, _) => BLOCK - 1,
                    _ => BLOCK,
                };
                let mut batch = sink
                    .begin_batch(input_frames)
                    .expect("Program must stay armed");
                for _ in 0..input_frames {
                    let frame = &frames[cursor];
                    cursor = (cursor + 1) % BLOCK;
                    assert!(
                        batch.push_frame(frame),
                        "input overflow at {minute}:{block}"
                    );
                }
            }
            for _ in 0..BLOCK {
                let frame = engine.next_output_frame();
                for (peak, sample) in peaks
                    .iter_mut()
                    .zip(frame.program.into_iter().chain(frame.monitor))
                {
                    assert!(
                        sample.abs() <= ceiling + 0.00001,
                        "bad sample {sample} at {minute}:{block}"
                    );
                    *peak = peak.max(sample.abs());
                }
            }
            poll_frames += BLOCK;
            if poll_frames >= RATE as usize / 20 {
                poll_frames -= RATE as usize / 20;
                polls += 1;
                let snapshot = handle.signal_state.snapshot();
                assert!(snapshot.rta.bins.iter().all(|v| v.is_finite()));
                limited |= snapshot.limiter.master_reduction_db < -0.1;
                match snapshot.details.unwrap() {
                    MeterDetails::Fx {
                        reverb,
                        delay,
                        chorus,
                    } => {
                        for (peak, pair) in wet.iter_mut().zip([reverb, delay, chorus]) {
                            *peak = peak.max(pair[0]).max(pair[1]);
                        }
                    }
                    MeterDetails::Io {
                        inputs,
                        program,
                        monitor,
                    } => {
                        io_active |= inputs.len() == INPUTS
                            && inputs.iter().all(|v| *v > 0.0)
                            && program.into_iter().chain(monitor).all(|v| v > 0.0);
                    }
                }
            }
        }
        let stats = metrics.snapshot();
        assert_eq!(polls, 1200);
        assert!(io_active && limited && stats.primed);
        assert!(peaks.into_iter().chain(wet).all(|v| v > 0.0));
        assert_eq!(stats.underruns, 0);
        assert_eq!(stats.trimmed_frames, 0);
        if minute == 1 || minute % 15 == 0 || minute == minutes {
            eprintln!("minute {minute}/{minutes}, {:.2}s elapsed, peak {peaks:.5?}, returns {wet:.5?}, {stats:?}", start.elapsed().as_secs_f64());
        }
    }
}
