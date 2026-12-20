use crate::dsp::smoothing::Smoother;
use crate::mixing::summing::sum_mono_into;
use crate::routing::{ChannelRoute, SendTapPoint};

const SEND_SMOOTH_MS: f32 = 10.0;
const TAP_COUNT: usize = 4;

/// Preallocated gains for one channel's sends, indexed by destination bus.
///
/// Each tap has its own ramp. Changing taps fades the previous tap out while
/// fading the new tap in, including when another change interrupts the fade.
/// The crossfade is linear because taps can contain the same correlated audio;
/// an equal-power crossfade would boost the level halfway through a change.
pub struct ChannelSends {
    buses: Vec<SendSmoothing>,
}

struct SendSmoothing {
    targets: [f32; TAP_COUNT],
    next_targets: [f32; TAP_COUNT],
    gains: [Smoother; TAP_COUNT],
}

impl ChannelSends {
    pub fn new(bus_count: usize, sample_rate: u32) -> Self {
        Self {
            buses: (0..bus_count)
                .map(|_| SendSmoothing {
                    targets: [0.0; TAP_COUNT],
                    next_targets: [0.0; TAP_COUNT],
                    gains: std::array::from_fn(|_| Smoother::new(0.0, sample_rate, SEND_SMOOTH_MS)),
                })
                .collect(),
        }
    }

    /// Set targets once per block before rendering any of the four taps.
    pub fn update(&mut self, route: &ChannelRoute) {
        for bus in &mut self.buses {
            bus.next_targets.fill(0.0);
        }

        for send in &route.sends {
            if !send.enabled || !send.level.is_finite() {
                continue;
            }
            if let Some(bus) = self.buses.get_mut(send.bus.0) {
                bus.next_targets[tap_index(send.tap_point)] += send.level.max(0.0);
            }
        }

        for bus in &mut self.buses {
            if bus.targets == bus.next_targets {
                continue;
            }
            bus.targets = bus.next_targets;
            for (gain, target) in bus.gains.iter_mut().zip(bus.targets) {
                gain.restart_ramp(target);
            }
        }
    }

    pub fn route_tap(
        &mut self,
        buffer: &[f32],
        tap_point: SendTapPoint,
        bus_buffers: &mut [Vec<f32>],
    ) {
        let tap = tap_index(tap_point);
        for (send, bus) in self.buses.iter_mut().zip(bus_buffers) {
            let gain = &mut send.gains[tap];
            if gain.is_settled() {
                // Most taps are inactive. Avoid a sample loop for those taps,
                // and retain the simple summing path for settled active sends.
                if gain.current() != 0.0 {
                    sum_mono_into(bus, buffer, gain.current());
                }
                continue;
            }
            for (output, input) in bus.iter_mut().zip(buffer) {
                *output += input * gain.next_value();
            }
        }
    }
}

const fn tap_index(tap: SendTapPoint) -> usize {
    match tap {
        SendTapPoint::PreEq => 0,
        SendTapPoint::PostEq => 1,
        SendTapPoint::PreFader => 2,
        SendTapPoint::PostFader => 3,
    }
}

#[cfg(test)]
mod tests {
    use super::ChannelSends;
    use crate::routing::{BusId, ChannelRoute, RoutingPlan, SendTapPoint};

    const TAPS: [SendTapPoint; 4] = [
        SendTapPoint::PreEq,
        SendTapPoint::PostEq,
        SendTapPoint::PreFader,
        SendTapPoint::PostFader,
    ];

    #[test]
    fn enabled_and_disabled_sends_fade_without_steps() {
        let mut plan = RoutingPlan::new(1, 1);
        let mut sends = ChannelSends::new(1, 1_000);
        plan.set_send_enabled(0, BusId(0), true).unwrap();

        let fade_in = render(&mut sends, &plan.channel_routes[0], [1.0; 4], 10);
        for (index, value) in fade_in[0].iter().enumerate() {
            assert!((*value - (index + 1) as f32 / 10.0).abs() < 0.000_001);
        }

        plan.set_send_enabled(0, BusId(0), false).unwrap();
        let fade_out = render(&mut sends, &plan.channel_routes[0], [1.0; 4], 12);
        for (index, value) in fade_out[0].iter().take(10).enumerate() {
            assert!((*value - (9 - index) as f32 / 10.0).abs() < 0.000_001);
        }
        assert_eq!(&fade_out[0][10..], &[0.0, 0.0]);
    }

    #[test]
    fn interrupted_level_ramps_start_from_the_current_gain() {
        let mut plan = RoutingPlan::new(1, 1);
        let mut sends = ChannelSends::new(1, 1_000);
        plan.set_send_enabled(0, BusId(0), true).unwrap();
        let first = render(&mut sends, &plan.channel_routes[0], [1.0; 4], 5);
        assert!((first[0][4] - 0.5).abs() < 0.000_001);

        plan.set_send_level(0, BusId(0), 0.25).unwrap();
        let second = render(&mut sends, &plan.channel_routes[0], [1.0; 4], 12);
        assert!((second[0][0] - 0.475).abs() < 0.000_001);
        assert!((second[0][11] - 0.25).abs() < 0.000_001);
    }

    #[test]
    fn tap_changes_keep_identical_signals_at_a_constant_level() {
        let mut plan = RoutingPlan::new(1, 1);
        let mut sends = ChannelSends::new(1, 1_000);
        plan.set_send_enabled(0, BusId(0), true).unwrap();
        plan.set_send_level(0, BusId(0), 0.8).unwrap();
        render(&mut sends, &plan.channel_routes[0], [0.5; 4], 10);

        // Interrupt each change before it settles. Old taps must continue
        // fading even when they are no longer the previous selected tap.
        for tap in TAPS {
            plan.set_send_tap_point(0, BusId(0), tap).unwrap();
            let output = render(&mut sends, &plan.channel_routes[0], [0.5; 4], 3);
            assert!(output[0]
                .iter()
                .all(|value| (*value - 0.4).abs() < 0.000_001));
        }
    }

    #[test]
    fn changing_taps_crossfades_the_actual_tap_signals() {
        let mut plan = RoutingPlan::new(1, 1);
        let mut sends = ChannelSends::new(1, 1_000);
        plan.set_send_enabled(0, BusId(0), true).unwrap();
        plan.set_send_tap_point(0, BusId(0), SendTapPoint::PreEq)
            .unwrap();
        render(
            &mut sends,
            &plan.channel_routes[0],
            [1.0, 0.8, 0.6, 0.25],
            10,
        );

        plan.set_send_tap_point(0, BusId(0), SendTapPoint::PostFader)
            .unwrap();
        let output = render(
            &mut sends,
            &plan.channel_routes[0],
            [1.0, 0.8, 0.6, 0.25],
            10,
        );
        for (index, value) in output[0].iter().enumerate() {
            let expected = 1.0 - 0.75 * (index + 1) as f32 / 10.0;
            assert!((*value - expected).abs() < 0.000_001);
        }
    }

    #[test]
    fn a_changed_destination_fades_out_the_previous_bus() {
        let mut plan = RoutingPlan::new(1, 2);
        let mut sends = ChannelSends::new(2, 1_000);
        plan.set_send_enabled(0, BusId(0), true).unwrap();
        render(&mut sends, &plan.channel_routes[0], [1.0; 4], 10);

        plan.channel_routes[0].sends[0].bus = BusId(1);
        let output = render(&mut sends, &plan.channel_routes[0], [1.0; 4], 10);
        assert!((output[0][0] - 0.9).abs() < 0.000_001);
        assert_eq!(output[0][9], 0.0);
        assert!((output[1][0] - 0.1).abs() < 0.000_001);
        assert_eq!(output[1][9], 1.0);
    }

    #[test]
    fn invalid_send_levels_fade_to_silence() {
        let mut plan = RoutingPlan::new(1, 1);
        let mut sends = ChannelSends::new(1, 1_000);
        plan.set_send_enabled(0, BusId(0), true).unwrap();
        render(&mut sends, &plan.channel_routes[0], [1.0; 4], 10);

        plan.channel_routes[0].sends[0].level = f32::NAN;
        let output = render(&mut sends, &plan.channel_routes[0], [1.0; 4], 10);
        assert!(output[0].iter().all(|value| value.is_finite()));
        assert_eq!(output[0][9], 0.0);
    }

    fn render(
        sends: &mut ChannelSends,
        route: &ChannelRoute,
        values: [f32; 4],
        frames: usize,
    ) -> Vec<Vec<f32>> {
        let mut buses = vec![vec![0.0; frames]; sends.buses.len()];
        sends.update(route);
        for (tap, value) in TAPS.into_iter().zip(values) {
            sends.route_tap(&vec![value; frames], tap, &mut buses);
        }
        buses
    }
}
