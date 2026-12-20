pub fn calculate_peak_and_rms(samples: &[f32]) -> (f32, f32) {
    if samples.is_empty() {
        return (0.0, 0.0);
    }

    let mut peak = 0.0_f32;

    let mut sum = 0.0_f32;

    for &sample in samples {
        let abs = sample.abs();

        if abs > peak {
            peak = abs;
        }

        sum += sample * sample;
    }

    let rms = (sum / samples.len() as f32).sqrt();

    (peak, rms)
}
