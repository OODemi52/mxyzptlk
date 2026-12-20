pub fn apply_input_gain(buffer: &mut [f32], gain: f32) {
    if gain == 1.0 {
        return;
    }

    for sample in buffer.iter_mut() {
        *sample *= gain;
    }
}

pub fn apply_polarity(buffer: &mut [f32], inverted: bool) {
    if !inverted {
        return;
    }

    for sample in buffer.iter_mut() {
        *sample = -*sample;
    }
}

pub fn apply_fader_gain(buffer: &mut [f32], gain: f32) {
    if gain == 1.0 {
        return;
    }

    for sample in buffer.iter_mut() {
        *sample *= gain;
    }
}
