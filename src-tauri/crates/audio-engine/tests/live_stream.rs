use mxyzptlk_audio_engine::io::{
    live_buffer_capacity, live_input_tap, LiveInputMetrics, LiveInputSink,
};
use mxyzptlk_audio_engine::signal::details::{MeterDetails, MeterView};
use mxyzptlk_audio_engine::{
    input_swap_channel, playback_tap, BusId, DelaySnapshot, Engine, EngineConfiguration,
    InputController, InputFormat, InputSwap,
};
use std::sync::Arc;

fn mixer() -> (Engine, InputController) {
    let config = EngineConfiguration {
        sample_rate: 48_000,
        block_size: 256,
        channel_count: 1,
        bus_count: 1,
    };
    let (controller, receiver) = input_swap_channel(config);
    (Engine::new(config, receiver), controller)
}

fn live_engine(input_rate: u32, period: usize) -> (Engine, LiveInputSink, Arc<LiveInputMetrics>) {
    let (mut engine, controller) = mixer();
    let metrics = Arc::new(LiveInputMetrics::default());
    let (sink, source) = live_input_tap(
        InputFormat {
            sample_rate: input_rate,
            channels: 1,
        },
        live_buffer_capacity(input_rate),
        metrics.clone(),
    );
    controller
        .send(InputSwap::Set { swap_id: 1, source })
        .unwrap();
    engine.set_program_period_frames(period);
    for _ in 0..period {
        assert_eq!(engine.next_output_frame().program, [0.0; 2]);
    }
    (engine, sink, metrics)
}

fn write(sink: &mut LiveInputSink, frames: usize, value: f32) {
    let mut batch = sink
        .begin_batch(frames)
        .expect("armed by the Program callback");
    for _ in 0..frames {
        assert!(batch.push_frame(&[value]));
    }
}

#[test]
fn startup_and_reprime_are_quiet_and_only_real_starvations_count() {
    let (mut engine, mut sink, metrics) = live_engine(48_000, 256);
    for _ in 0..3 {
        write(&mut sink, 256, 0.5);
        for _ in 0..256 {
            assert_eq!(engine.next_output_frame().program, [0.0; 2]);
        }
    }
    assert!(!metrics.snapshot().primed);
    assert_eq!(metrics.snapshot().target_frames, 1_024);
    assert_eq!(metrics.snapshot().underruns, 0);
    write(&mut sink, 256, 0.5);
    let _ = engine.next_output_frame();
    assert!(metrics.snapshot().primed);
    let mut heard = false;
    for _ in 0..8_191 {
        heard |= engine.next_output_frame().program[0] > 0.1;
    }
    assert!(heard);
    assert!(!metrics.snapshot().primed);
    assert_eq!(metrics.snapshot().underruns, 1);
    for _ in 0..8 {
        write(&mut sink, 256, 0.5);
        for _ in 0..256 {
            let _ = engine.next_output_frame();
        }
    }
    assert!(metrics.snapshot().primed);
    assert_eq!(metrics.snapshot().underruns, 1);
    assert!(engine.next_output_frame().program[0] > 0.1);
}

#[test]
fn switching_program_discards_the_live_fifo_dsp_history_and_partial_block() {
    let (mut engine, mut sink, metrics) = live_engine(48_000, 256);
    for _ in 0..10 {
        write(&mut sink, 256, 0.5);
        for _ in 0..256 {
            let _ = engine.next_output_frame();
        }
    }
    assert!(engine.next_output_frame().program[0] > 0.1);
    engine.suspend_live_input();
    assert!(!metrics.snapshot().primed);
    assert!(sink.begin_batch(256).is_none());
    assert_eq!(engine.next_output_frame().program, [0.0; 2]);
    for _ in 0..10 {
        write(&mut sink, 256, -0.5);
        for _ in 0..256 {
            let frame = engine.next_output_frame();
            assert!(frame.program[0] <= 0.0 && frame.monitor[0] <= 0.0);
        }
    }
    assert!(engine.next_output_frame().program[0] < -0.1);
    assert_eq!(metrics.snapshot().underruns, 0);
    assert_eq!(metrics.snapshot().trimmed_frames, 0);
}

#[test]
fn retiring_program_after_an_input_clear_cannot_replay_a_frozen_echo() {
    let (mut engine, controller) = mixer();
    let handle = engine.handle();
    handle.parameters.delay().apply(&DelaySnapshot {
        enabled: true,
        bus_index: 0,
        time_ms: 375.0,
        return_gain_db: 0.0,
        ..Default::default()
    });
    {
        let mut routing = handle.routing.write().unwrap();
        routing.set_send_enabled(0, BusId(0), true).unwrap();
        routing.set_send_level(0, BusId(0), 1.0).unwrap();
        routing.set_bus_to_master(BusId(0), false).unwrap();
    }
    let (mut sink, source) = live_input_tap(
        InputFormat {
            sample_rate: 48_000,
            channels: 1,
        },
        8_192,
        Default::default(),
    );
    controller
        .send(InputSwap::Set { swap_id: 1, source })
        .unwrap();
    for _ in 0..256 {
        engine.next_output_frame();
    }
    for _ in 0..12 {
        write(&mut sink, 256, 0.5);
        for _ in 0..256 {
            engine.next_output_frame();
        }
    }
    assert!(handle.signal_state.snapshot().levels.buses[0].peak > 0.1);
    controller.send(InputSwap::Clear { swap_id: 2 }).unwrap();
    for _ in 0..128 {
        engine.next_output_frame();
    }
    assert!(!handle.signal_state.snapshot().input.connected);
    engine.suspend_live_input();
    // Longer than the 18,000-frame delay and its limiter lookahead.
    for _ in 0..20_000 {
        let frame = engine.next_output_frame();
        assert_eq!(frame.program, [0.0; 2]);
        assert_eq!(frame.monitor, [0.0; 2]);
    }
}

#[test]
fn playback_disarmed_while_program_is_stopped_stays_private_on_restart() {
    for cut in [128, 256] {
        let (mut engine, controller) = mixer();
        let signal = engine.handle().signal_state;
        signal.details.set_view(MeterView::Io);
        let (mut sink, source, clock) = playback_tap(
            InputFormat {
                sample_rate: 48_000,
                channels: 1,
            },
            8_192,
        );
        for _ in 0..8_192 {
            assert!(sink.push_frame(&[0.5]));
        }
        clock.set_program_enabled(true);
        clock.set_playing(true);
        controller
            .send(InputSwap::Set { swap_id: 1, source })
            .unwrap();
        for _ in 0..2_048 + cut - 1 {
            engine.next_output_frame();
        }
        assert!(engine.next_output_frame().program[0] > 0.1);
        let position = clock.consumed_frames();
        engine.suspend_live_input();
        clock.set_program_enabled(false);
        assert_eq!(clock.consumed_frames(), position);
        let Some(MeterDetails::Io {
            inputs,
            program,
            monitor,
        }) = signal.snapshot().details
        else {
            panic!("the output change should retain the active meter view")
        };
        assert_eq!(inputs, [0.0]);
        assert_eq!(program, [0.0; 2]);
        assert_eq!(monitor, [0.0; 2]);
        let mut heard_monitor = false;
        for _ in 0..1_024 {
            let frame = engine.next_output_frame();
            assert_eq!(frame.program, [0.0; 2]);
            heard_monitor |= frame.monitor[0] > 0.1;
        }
        assert!(heard_monitor);
        assert_eq!(clock.consumed_frames(), position + 1_024);
        assert_eq!(clock.underflow_frames(), 0);
    }
}

#[test]
fn live_clock_handles_unequal_bursts_and_sample_rates() {
    for (input_rate, input, program) in [
        (48_000, 256, 256),
        (48_000, 1_024, 1_024),
        (48_000, 256, 2_048),
        (44_100, 512, 1_024),
        (96_000, 1_024, 256),
    ] {
        let (mut engine, mut sink, metrics) = live_engine(input_rate, program);
        let mut written = 0;
        let mut played = 0;
        let mut peak = 0.0_f32;
        while played < 24_000 {
            while written * 48_000 <= played * input_rate as usize {
                write(&mut sink, input, 0.5);
                written += input;
            }
            for _ in 0..program {
                peak = peak.max(engine.next_output_frame().program[0]);
            }
            played += program;
        }
        let metrics = metrics.snapshot();
        assert!(metrics.primed && peak > 0.1);
        assert_eq!(
            metrics.trimmed_frames, 0,
            "{input}/{program} at {input_rate}"
        );
        assert_eq!(metrics.underruns, 0, "{input}/{program} at {input_rate}");
    }
}

#[test]
fn alternating_device_periods_prime_once_and_release_the_extra_reserve() {
    for (input, program) in [
        (&[256][..], &[1_024, 256][..]),
        (&[256], &[2_048, 256]),
        (&[256], &[4_096]),
        (&[4_096], &[256]),
        (&[2_048, 256], &[4_096, 256]),
        (&[4_096, 256], &[4_096]),
    ] {
        let (mut engine, mut sink, metrics) = live_engine(48_000, program[0]);
        let mut played = 0;
        let mut written = 0;
        let mut packets = input.iter().copied().cycle().peekable();
        for period in program.iter().copied().cycle() {
            // Deliver only complete hardware packets, with no clock drift.
            while written + packets.peek().unwrap() <= played {
                let frames = packets.next().unwrap();
                write(&mut sink, frames, 0.5);
                written += frames;
            }
            engine.set_program_period_frames(period);
            for _ in 0..period {
                let sample = engine.next_output_frame().program[0];
                if played >= 16_384 {
                    assert!(sample > 0.1, "{input:?} / {program:?} at {played}");
                }
                played += 1;
            }
            if played >= 32_768 {
                break;
            }
        }
        let peak = input.iter().chain(program).max().unwrap();
        assert_eq!(metrics.snapshot().target_frames, peak * 2);
        engine.set_program_period_frames(256);
        for _ in 0..112 {
            write(&mut sink, 256, 0.5);
            for _ in 0..256 {
                assert!(engine.next_output_frame().program[0] > 0.1);
            }
        }
        let state = metrics.snapshot();
        assert!(state.primed);
        assert_eq!(state.target_frames, 1_024);
        assert_eq!(state.trimmed_frames, 0, "{input:?} / {program:?}");
        assert_eq!(state.underruns, 0, "{input:?} / {program:?}");
    }
}

#[test]
fn unusually_deep_backlog_is_counted_and_only_the_fresh_tail_is_rendered() {
    let (mut engine, mut sink, metrics) = live_engine(48_000, 256);
    for _ in 0..12 {
        write(&mut sink, 256, 0.5);
    }
    for _ in 0..4 {
        write(&mut sink, 256, -0.5);
    }
    let mut low = 0.0_f32;
    for _ in 0..768 {
        let value = engine.next_output_frame().program[0];
        assert!(value <= 0.0);
        low = low.min(value);
    }
    assert!(low < -0.1);
    assert_eq!(metrics.snapshot().trimmed_frames, 3_072);
    assert_eq!(metrics.snapshot().underruns, 0);
}

#[test]
fn equal_nominal_rates_absorb_clock_drift_and_an_occasional_late_packet() {
    // A 0.1% clock difference moves 1,152 frames in 24 seconds, more than
    // the normal 1,024-frame reserve. Deliver one packet late periodically.
    for step in [999, 1_001] {
        let (mut engine, mut sink, metrics) = live_engine(48_000, 256);
        let mut due = 0;
        for block in 0..4_500 {
            due += step;
            if block % 211 != 101 {
                while due >= 1_000 {
                    write(&mut sink, 256, 0.5);
                    due -= 1_000;
                }
            }
            for _ in 0..256 {
                let sample = engine.next_output_frame().program[0];
                if block > 32 {
                    assert!(sample > 0.1, "interruption at block {block}, step {step}");
                }
            }
        }
        let snapshot = metrics.snapshot();
        assert!(snapshot.primed);
        assert!(snapshot.buffered_frames < 2 * snapshot.target_frames);
        assert_eq!(snapshot.trimmed_frames, 0);
        assert_eq!(snapshot.underruns, 0);
    }
}
