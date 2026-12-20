use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicUsize, Ordering};

// Each effect has a named, serializable snapshot and an atomic parameter block.
// One set of ranges drives IPC validation and the final DSP-side clamps.
macro_rules! effect {
    ($snapshot:ident, $params:ident, $bus:literal, $( $name:ident: ($default:expr, $min:expr, $max:expr) ),+ $(,)?) => {
        #[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
        #[serde(default)]
        pub struct $snapshot {
            pub enabled: bool,
            pub bus_index: usize,
            $(pub $name: f32,)+
        }
        impl Default for $snapshot {
            fn default() -> Self {
                Self { enabled: false, bus_index: $bus, $($name: $default,)+ }
            }
        }
        impl $snapshot {
            pub fn valid_controls(&self) -> bool {
                $(($min..=$max).contains(&self.$name))&&+
            }
        }
        #[derive(Debug)]
        pub struct $params {
            enabled: AtomicBool,
            bus_index: AtomicUsize,
            $($name: AtomicU32,)+
        }
        impl Default for $params {
            fn default() -> Self { Self::new() }
        }
        impl $params {
            pub fn new() -> Self {
                let value = $snapshot::default();
                Self {
                    enabled: AtomicBool::new(value.enabled),
                    bus_index: AtomicUsize::new(value.bus_index),
                    $($name: AtomicU32::new(value.$name.to_bits()),)+
                }
            }
            pub fn enabled(&self) -> bool { self.enabled.load(Ordering::Relaxed) }
            pub fn bus_index(&self) -> usize { self.bus_index.load(Ordering::Relaxed) }
            $(pub fn $name(&self) -> f32 {
                f32::from_bits(self.$name.load(Ordering::Relaxed))
            })+
            pub fn snapshot(&self) -> $snapshot {
                $snapshot {
                    enabled: self.enabled(),
                    bus_index: self.bus_index(),
                    $($name: self.$name(),)+
                }
            }
            pub fn apply(&self, value: &$snapshot) {
                self.enabled.store(value.enabled, Ordering::Relaxed);
                self.bus_index.store(value.bus_index.min(31), Ordering::Relaxed);
                $(
                    let v = value.$name;
                    let bounded = if v.is_finite() { v.clamp($min, $max) } else { $default };
                    self.$name.store(bounded.to_bits(), Ordering::Relaxed);
                )+
            }
            pub fn copy_from(&self, source: &Self) {
                self.enabled.store(source.enabled(), Ordering::Relaxed);
                self.bus_index.store(source.bus_index(), Ordering::Relaxed);
                $(self.$name.store(source.$name.load(Ordering::Relaxed), Ordering::Relaxed);)+
            }
        }
    };
}

effect!(ReverbSnapshot, ReverbParameters, 15,
    decay_seconds: (1.8, 0.2, 8.0),
    damping: (0.5, 0.0, 1.0),
    return_gain_db: (-12.0, -60.0, 6.0),
);

effect!(DelaySnapshot, DelayParameters, 14,
    time_ms: (375.0, 50.0, 1000.0),
    feedback: (0.28, 0.0, 0.65),
    width: (0.75, 0.0, 1.0),
    return_gain_db: (-18.0, -60.0, 6.0),
);

effect!(ChorusSnapshot, ChorusParameters, 13,
    rate_hz: (0.45, 0.1, 3.0),
    depth_ms: (2.0, 0.5, 6.0),
    width: (0.8, 0.0, 1.0),
    return_gain_db: (-18.0, -60.0, 6.0),
);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_copy_and_clamps_bound_untrusted_feedback() {
        let source = DelayParameters::new();
        let params = DelayParameters::new();
        let mut value = DelaySnapshot {
            enabled: true,
            bus_index: 3,
            time_ms: 815.0,
            ..Default::default()
        };
        source.apply(&value);
        params.copy_from(&source);
        assert_eq!(params.snapshot(), value);
        for invalid in [1.0, -0.1, f32::NAN, f32::INFINITY] {
            value.feedback = invalid;
            assert!(!value.valid_controls());
            params.apply(&value);
            assert!(params.snapshot().valid_controls());
        }
    }
}
