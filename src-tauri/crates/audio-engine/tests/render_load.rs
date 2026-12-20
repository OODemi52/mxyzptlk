//! Optional repeatable renderer timing, independent of hardware and the WebView.
//! From src-tauri, run cargo test --release -p mxyzptlk_audio_engine --test
//! render_load -- --ignored --nocapture
use mxyzptlk_audio_engine::{
    input_swap_channel, input_tap, Engine, EngineConfiguration, InputFormat, InputSwap,
};
use std::hint::black_box;
use std::time::Instant;

#[test]
#[ignore = "optional timing measurement, use release mode"]
fn measure_render_load() {
    const BLOCK: usize = 256;
    const RATE: u32 = 48_000;
    const CHANNELS: usize = 32;
    const BLOCKS: usize = 1_875; // 10 seconds of program audio
    let config = EngineConfiguration {
        sample_rate: RATE,
        block_size: BLOCK,
        channel_count: CHANNELS,
        bus_count: 16,
    };
    let audio: Vec<[f32; CHANNELS]> = (0..BLOCK)
        .map(|t| {
            std::array::from_fn(|ch| {
                let phase = ((ch + 1) * t) as f32 / BLOCK as f32;
                (phase * std::f32::consts::TAU).sin() * 0.025
            })
        })
        .collect();
    for processing in [false, true] {
        let (controller, receiver) = input_swap_channel(config);
        let mut engine = Engine::new(config, receiver);
        let (mut sink, source) = input_tap(
            InputFormat {
                sample_rate: RATE,
                channels: CHANNELS,
            },
            BLOCK * 8,
        );
        controller
            .send(InputSwap::Set { swap_id: 1, source })
            .unwrap();
        let handle = engine.handle();
        if processing {
            for channel in handle.parameters.channels().iter().take(16) {
                channel.compressor().set_enabled(true);
                channel.compressor().set_threshold_db(-35.0);
                let band = channel.eq_band(1).unwrap();
                band.set_gain_db(-3.0);
                band.set_enabled(true);
            }
        }
        for _ in 0..4 {
            for frame in &audio {
                assert!(sink.push_frame(frame));
            }
        }
        let mut timings = [0.0_f64; 3];
        let mut checksum = 0.0;
        for seconds in &mut timings {
            let start = Instant::now();
            for _ in 0..BLOCKS {
                for frame in &audio {
                    assert!(sink.push_frame(black_box(frame)));
                }
                for _ in 0..BLOCK {
                    let frame = black_box(engine.next_output_frame());
                    checksum += frame.program[0] as f64;
                }
            }
            *seconds = start.elapsed().as_secs_f64();
        }
        assert!(checksum.is_finite());
        timings.sort_by(f64::total_cmp);
        eprintln!(
            "32 channels, 16 buses, 16 compressors + EQ {processing}, {:.2}% of real time ({timings:.4?} s per 10 s), checksum {checksum:.8}",
            timings[1] * 10.0
        );
    }
}
