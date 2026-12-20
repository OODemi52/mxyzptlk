use crate::dsp::limiter::Limiter;
use crate::signal::limiter::LimiterReductionState;

pub fn apply_master_gain(left: &mut [f32], right: &mut [f32], gain: f32) {
    if gain == 1.0 {
        return;
    }

    for index in 0..left.len() {
        left[index] *= gain;

        right[index] *= gain;
    }
}

pub fn apply_master_limiter(
    limiter: &mut Limiter,
    left: &mut [f32],
    right: &mut [f32],
    limiter_state: &LimiterReductionState,
) {
    let limiter_scale = limiter.apply_stereo(left, right);

    let limiter_reduction_db = if limiter_scale >= 1.0 {
        0.0
    } else {
        20.0 * limiter_scale.log10()
    };

    limiter_state.set_master_reduction_db(limiter_reduction_db);
}

pub fn interleave_stereo(left: &[f32], right: &[f32], output: &mut [f32]) {
    for (index, out) in output.as_chunks_mut::<2>().0.iter_mut().enumerate() {
        out[0] = left[index];

        out[1] = right[index];
    }
}
