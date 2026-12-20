use std::f32::consts::PI;

pub fn apply_pan(pan: f32) -> (f32, f32) {
    let pan_angle = (pan.clamp(-1.0, 1.0) + 1.0) * 0.25 * PI;

    (pan_angle.cos(), pan_angle.sin())
}
