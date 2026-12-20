use crate::mixing::pan::apply_pan;
use crate::mixing::summing::sum_stereo_into;
use crate::routing::ChannelRoute;

pub fn route_channel_to_master(
    route: &ChannelRoute,
    buffer: &[f32],
    pan: f32,
    master_left: &mut [f32],
    master_right: &mut [f32],
) {
    if !route.to_master {
        return;
    }
    let (pan_left, pan_right) = apply_pan(pan);
    sum_stereo_into(master_left, master_right, buffer, pan_left, pan_right);
}
