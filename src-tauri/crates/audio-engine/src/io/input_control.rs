use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use ringbuf::traits::{Consumer, Producer, Split};
use ringbuf::{HeapCons, HeapProd, HeapRb};

use super::{InputSource, InputSwap};
use crate::mixing::input::AdaptiveInputResampler;
use crate::state::EngineConfiguration;

pub(crate) const INPUT_SWAP_CAPACITY: usize = 4;
const RETIRED_INPUT_CAPACITY: usize = 4;

/// The control-thread side of input changes. Preparing and retiring an input
/// can allocate or free memory, so neither `send` nor `maintain` belongs in an
/// audio callback.
#[derive(Clone)]
pub struct InputController {
    configuration: EngineConfiguration,
    control: Arc<Mutex<ControlState>>,
    status: Arc<SwapStatus>,
}

/// The engine side of the handoff. Its queues have fixed capacity and all
/// operations used by the callback are nonblocking and allocation-free.
pub struct InputReceiver {
    updates: HeapCons<PreparedSwap>,
    retired: HeapProd<PreparedInput>,
    status: Arc<SwapStatus>,
}

struct ControlState {
    updates: HeapProd<PreparedSwap>,
    retired: HeapCons<PreparedInput>,
    pending: Option<PreparedSwap>,
}

struct SwapStatus {
    latest_id: AtomicU64,
    monitor_only_id: AtomicU64,
    connected: AtomicBool,
    #[cfg(test)]
    dropped_inputs: Arc<std::sync::atomic::AtomicUsize>,
}

// Keep ownership inline in the preallocated queue. Boxing the large variant
// would make consuming an update free its box on the audio callback.
#[allow(clippy::large_enum_variant)]
pub(crate) enum PreparedSwap {
    Set { swap_id: u64, input: PreparedInput },
    Clear { swap_id: u64 },
}

pub(crate) struct PreparedInput {
    pub swap_id: u64,
    pub source: InputSource,
    pub resampler: AdaptiveInputResampler,
    #[cfg(test)]
    dropped_inputs: Arc<std::sync::atomic::AtomicUsize>,
}

/// Build this pair before starting audio. The forward and retirement queues
/// are bounded even while the program output (the engine clock) is stopped.
pub fn input_swap_channel(configuration: EngineConfiguration) -> (InputController, InputReceiver) {
    let (updates, receiver) = HeapRb::new(INPUT_SWAP_CAPACITY).split();
    let (retired, reclaimer) = HeapRb::new(RETIRED_INPUT_CAPACITY).split();
    let status = Arc::new(SwapStatus {
        latest_id: AtomicU64::new(0),
        monitor_only_id: AtomicU64::new(0),
        connected: AtomicBool::new(true),
        #[cfg(test)]
        dropped_inputs: Arc::new(std::sync::atomic::AtomicUsize::new(0)),
    });

    (
        InputController {
            configuration,
            control: Arc::new(Mutex::new(ControlState {
                updates,
                retired: reclaimer,
                pending: None,
            })),
            status: status.clone(),
        },
        InputReceiver {
            updates: receiver,
            retired,
            status,
        },
    )
}

impl InputController {
    /// Admit an input change without waiting for the output callback.
    ///
    /// Queued changes retain their order. If the fixed queue fills, only the
    /// newest not-yet-queued change is retained; superseded inputs are dropped
    /// here, on the control thread. Generation checks prevent an older queued
    /// input from becoming active while the newest one awaits `maintain`.
    pub fn send(&self, swap: InputSwap) -> Result<(), &'static str> {
        let mut control = self
            .control
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        control.maintain();
        if !self.status.connected.load(Ordering::Acquire) {
            return Err("audio engine input receiver is unavailable");
        }

        let swap_id = match &swap {
            InputSwap::Set { swap_id, .. } | InputSwap::Clear { swap_id } => *swap_id,
        };
        if swap_id < self.status.latest_id.load(Ordering::Acquire) {
            return Ok(());
        }

        let prepared = match swap {
            InputSwap::Set { swap_id, source } => {
                let resampler = AdaptiveInputResampler::new(
                    source.format.sample_rate,
                    self.configuration.sample_rate,
                    source.format.channels,
                    self.configuration.block_size,
                );
                // Publish safety intent even if the handoff queue is full.
                // The caller may apply the remix immediately after send returns,
                // while the old live source is still being faded out.
                if !source.program_enabled() {
                    self.status
                        .monitor_only_id
                        .store(swap_id, Ordering::Release);
                }
                PreparedSwap::Set {
                    swap_id,
                    input: PreparedInput {
                        swap_id,
                        source,
                        resampler,
                        #[cfg(test)]
                        dropped_inputs: self.status.dropped_inputs.clone(),
                    },
                }
            }
            InputSwap::Clear { swap_id } => PreparedSwap::Clear { swap_id },
        };
        self.status.latest_id.store(swap_id, Ordering::Release);
        // A full queue must not block device selection when output is stopped.
        // Replacing this one control-owned slot also frees obsolete buffers here.
        control.pending = Some(prepared);
        control.flush_pending();
        Ok(())
    }

    /// Call periodically from the input manager, including while no input or
    /// output device is running. This frees retired buffers and publishes the
    /// newest deferred update once the engine has made room in the queue.
    pub fn maintain(&self) {
        self.control
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .maintain();
    }

    #[cfg(test)]
    pub(crate) fn dropped_input_count(&self) -> usize {
        self.status.dropped_inputs.load(Ordering::Relaxed)
    }
}

impl ControlState {
    fn maintain(&mut self) {
        while let Some(input) = self.retired.try_pop() {
            drop(input);
        }
        self.flush_pending();
    }

    fn flush_pending(&mut self) {
        if let Some(pending) = self.pending.take() {
            self.pending = self.updates.try_push(pending).err();
        }
    }
}

impl InputReceiver {
    pub(crate) fn next(&mut self) -> Option<PreparedSwap> {
        self.updates.try_pop()
    }

    pub(crate) fn latest_id(&self) -> u64 {
        self.status.latest_id.load(Ordering::Acquire)
    }

    /// A newer monitor-only source must silence the program before that source
    /// is admitted. Once its generation is active, its clock controls arming.
    /// The monotonically increasing watermark also keeps a superseded private
    /// source blocked until a later live/clear generation takes effect.
    pub(crate) fn monitor_only_after(&self, input_id: u64) -> bool {
        self.status.monitor_only_id.load(Ordering::Acquire) > input_id
    }

    /// Failed retirement leaves ownership with the engine. Never discard a
    /// failed push: doing so would free the input's buffers in the callback.
    pub(crate) fn retire(&mut self, input: &mut Option<PreparedInput>) -> bool {
        if let Some(retired) = input.take() {
            *input = self.retired.try_push(retired).err();
        }
        input.is_none()
    }
}

impl Drop for InputReceiver {
    fn drop(&mut self) {
        self.status.connected.store(false, Ordering::Release);
    }
}

#[cfg(test)]
impl Drop for PreparedInput {
    fn drop(&mut self) {
        self.dropped_inputs.fetch_add(1, Ordering::Relaxed);
    }
}

#[cfg(test)]
mod tests {
    use super::{input_swap_channel, PreparedSwap, INPUT_SWAP_CAPACITY};
    use crate::io::{input_tap, playback_tap, InputFormat, InputSwap};
    use crate::state::EngineConfiguration;
    use ringbuf::traits::Observer;

    fn configuration() -> EngineConfiguration {
        EngineConfiguration {
            sample_rate: 48_000,
            block_size: 64,
            channel_count: 1,
            bus_count: 1,
        }
    }

    fn input(swap_id: u64) -> InputSwap {
        let (_, source) = input_tap(
            InputFormat {
                sample_rate: 48_000,
                channels: 1,
            },
            64,
        );
        InputSwap::Set { swap_id, source }
    }

    #[test]
    fn stopped_output_keeps_only_a_bounded_number_of_inputs() {
        let (control, mut receiver) = input_swap_channel(configuration());
        for swap_id in 1..=100 {
            control.send(input(swap_id)).unwrap();
        }
        assert_eq!(receiver.updates.occupied_len(), INPUT_SWAP_CAPACITY);
        assert_eq!(control.dropped_input_count(), 100 - INPUT_SWAP_CAPACITY - 1);
        assert_eq!(receiver.latest_id(), 100);

        for expected_id in 1..=INPUT_SWAP_CAPACITY as u64 {
            let PreparedSwap::Set { swap_id, input } = receiver.next().unwrap() else {
                panic!("expected prepared input");
            };
            assert_eq!(swap_id, expected_id);
            assert!(receiver.retire(&mut Some(input)));
        }
        control.maintain();
        let PreparedSwap::Set { swap_id, .. } = receiver.next().unwrap() else {
            panic!("expected newest deferred input");
        };
        assert_eq!(swap_id, 100);
        assert_eq!(control.dropped_input_count(), 100);
    }

    #[test]
    fn retired_inputs_are_freed_by_control_maintenance() {
        let (control, mut receiver) = input_swap_channel(configuration());
        control.send(input(1)).unwrap();
        let PreparedSwap::Set { input, .. } = receiver.next().unwrap() else {
            panic!("expected prepared input");
        };
        assert!(receiver.retire(&mut Some(input)));
        assert_eq!(control.dropped_input_count(), 0);
        control.maintain();
        assert_eq!(control.dropped_input_count(), 1);
    }

    #[test]
    fn an_old_generation_cannot_replace_a_newer_clear() {
        let (control, mut receiver) = input_swap_channel(configuration());
        control.send(InputSwap::Clear { swap_id: 2 }).unwrap();
        control.send(input(1)).unwrap();
        assert_eq!(receiver.latest_id(), 2);
        assert!(matches!(
            receiver.next(),
            Some(PreparedSwap::Clear { swap_id: 2 })
        ));
        assert!(receiver.next().is_none());
    }

    #[test]
    fn monitor_only_intent_is_visible_before_admission_and_ignores_old_requests() {
        let (control, receiver) = input_swap_channel(configuration());
        let format = InputFormat {
            sample_rate: 48_000,
            channels: 1,
        };
        let (_, source, _) = playback_tap(format, 64);
        control.send(InputSwap::Set { swap_id: 2, source }).unwrap();
        assert!(receiver.monitor_only_after(1));
        assert!(!receiver.monitor_only_after(2));
        control.send(InputSwap::Clear { swap_id: 3 }).unwrap();
        assert!(!receiver.monitor_only_after(3));
        let (_, source, _) = playback_tap(format, 64);
        control.send(InputSwap::Set { swap_id: 1, source }).unwrap();
        assert!(receiver.monitor_only_after(1));
        assert!(!receiver.monitor_only_after(3));
        control.send(input(4)).unwrap();
        assert!(!receiver.monitor_only_after(4));
    }

    #[test]
    fn sending_after_engine_shutdown_reports_failure() {
        let (control, receiver) = input_swap_channel(configuration());
        drop(receiver);
        assert!(control.send(input(1)).is_err());
    }
}
