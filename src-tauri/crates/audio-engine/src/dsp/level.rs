/// Tap each wet return after its gain and stereo processing, before summing.
/// Keep the dry mix out of this measurement, even when it is much louder.
pub(super) fn sum_wet_return(
    left: &mut f32,
    right: &mut f32,
    wet: [f32; 2],
    peaks: &mut Option<&mut [f32; 2]>,
) {
    *left += wet[0];
    *right += wet[1];
    if let Some(peak) = peaks {
        peak[0] = peak[0].max(wet[0].abs());
        peak[1] = peak[1].max(wet[1].abs());
    }
}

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
