use crate::mixing::pan::apply_pan;
use crate::mixing::summing::sum_stereo_into;
use crate::routing::Bus;
use crate::state::BusParameters;

pub fn sum_buses_into_master(
    bus_buffers: &[Vec<f32>],
    bus_parameters: &[BusParameters],
    bus_routes: &[Bus],
    master_left: &mut [f32],
    master_right: &mut [f32],
    solo_active: bool,
) {
    for (index, bus) in bus_buffers.iter().enumerate() {
        let params = match bus_parameters.get(index) {
            Some(params) => params,
            None => continue,
        };

        let route = match bus_routes.get(index) {
            Some(route) => route,
            None => continue,
        };

        if !route.to_master {
            continue;
        }

        if params.muted() || params.group_muted() {
            continue;
        }

        if solo_active && !params.solo() {
            continue;
        }

        let gain = params.gain_linear();
        let (pan_left, pan_right) = apply_pan(params.pan());

        sum_stereo_into(
            master_left,
            master_right,
            bus,
            gain * pan_left,
            gain * pan_right,
        );
    }
}
