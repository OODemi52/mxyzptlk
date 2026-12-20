pub fn clear_buffers(buffers: &mut [Vec<f32>]) {
    for buffer in buffers.iter_mut() {
        for sample in buffer.iter_mut() {
            *sample = 0.0;
        }
    }
}

pub fn clear_stereo_buffers(left: &mut [f32], right: &mut [f32]) {
    for sample in left.iter_mut() {
        *sample = 0.0;
    }
    for sample in right.iter_mut() {
        *sample = 0.0;
    }
}
