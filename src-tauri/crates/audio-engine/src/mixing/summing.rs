pub fn sum_mono_into(dest: &mut [f32], source: &[f32], gain: f32) {
    if gain == 0.0 {
        return;
    }
    for (dst, src) in dest.iter_mut().zip(source.iter()) {
        *dst += *src * gain;
    }
}

pub fn sum_stereo_into(
    left: &mut [f32],
    right: &mut [f32],
    source: &[f32],
    gain_left: f32,
    gain_right: f32,
) {
    if gain_left == 0.0 && gain_right == 0.0 {
        return;
    }

    for index in 0..source.len() {
        let sample = source[index];
        left[index] += sample * gain_left;
        right[index] += sample * gain_right;
    }
}
