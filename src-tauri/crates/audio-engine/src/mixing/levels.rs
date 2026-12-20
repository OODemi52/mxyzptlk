use crate::dsp::level::calculate_peak_and_rms;
use crate::signal::level::LevelState;

pub fn update_channel_levels(levels: &LevelState, index: usize, buffer: &[f32]) {
    let (peak, rms) = calculate_peak_and_rms(buffer);

    levels.set_channel(index, peak, rms);
}

pub fn update_post_fader_channel_levels(levels: &LevelState, index: usize, buffer: &[f32]) {
    let (peak, rms) = calculate_peak_and_rms(buffer);

    levels.set_channel_post_fader(index, peak, rms);
}

pub fn update_master_levels(levels: &LevelState, left: &[f32], right: &[f32]) {
    let (left_peak, left_rms) = calculate_peak_and_rms(left);

    let (right_peak, right_rms) = calculate_peak_and_rms(right);

    levels.set_master(left_peak, left_rms, right_peak, right_rms);
}

pub fn update_bus_levels(
    levels: &LevelState,
    index: usize,
    buffer: &[f32],
    gain_linear: f32,
    muted: bool,
) {
    if muted {
        levels.set_bus(index, 0.0, 0.0);
        return;
    }

    let (peak, rms) = calculate_peak_and_rms(buffer);

    let peak_scaled = peak * gain_linear;

    let rms_scaled = rms * gain_linear;

    levels.set_bus(index, peak_scaled, rms_scaled);
}
