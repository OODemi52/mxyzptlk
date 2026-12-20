use serde::{Deserialize, Serialize};
use std::sync::atomic::{fence, AtomicU32, AtomicU64, Ordering};

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
#[repr(u32)]
pub enum RtaTargetKind {
    None = 0,
    Channel = 1,
    Bus = 2,
    Master = 3,
}

impl RtaTargetKind {
    fn from_u32(value: u32) -> Self {
        match value {
            1 => RtaTargetKind::Channel,
            2 => RtaTargetKind::Bus,
            3 => RtaTargetKind::Master,
            _ => RtaTargetKind::None,
        }
    }
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct RtaTarget {
    pub kind: RtaTargetKind,
    pub index: u32,
}

// Lower 34 bits identify the strip. The rest distinguish consecutive visits
// to the same strip, including a close and reopen between two audio blocks.
const NEXT_REQUEST: u64 = 1 << 34;
const TARGET_MASK: u64 = NEXT_REQUEST - 1;

impl RtaTarget {
    fn packed(self) -> u64 {
        ((self.kind as u64) << 32) | u64::from(self.index)
    }

    fn unpack(request: u64) -> Self {
        Self {
            kind: RtaTargetKind::from_u32(((request & TARGET_MASK) >> 32) as u32),
            index: request as u32,
        }
    }

    pub fn none() -> Self {
        Self {
            kind: RtaTargetKind::None,
            index: 0,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RtaSnapshot {
    pub target: RtaTarget,
    pub bins: Vec<f32>,
}

pub struct RtaState {
    requested: AtomicU64,
    published: AtomicU64,
    sequence: AtomicU64,
    bins: Vec<AtomicU32>,
}

impl RtaState {
    pub fn new(bin_count: usize) -> Self {
        let count = bin_count.max(1);
        Self {
            requested: AtomicU64::new(0),
            published: AtomicU64::new(0),
            sequence: AtomicU64::new(0),
            bins: (0..count)
                .map(|_| AtomicU32::new(DEFAULT_BIN_DB.to_bits()))
                .collect(),
        }
    }

    pub fn bin_count(&self) -> usize {
        self.bins.len()
    }

    pub fn set_target(&self, kind: RtaTargetKind, index: u32) {
        let target = RtaTarget { kind, index }.packed();
        let _ = self
            .requested
            .fetch_update(Ordering::Release, Ordering::Relaxed, |previous| {
                if previous & TARGET_MASK == target {
                    return None;
                }
                Some((previous.wrapping_add(NEXT_REQUEST) & !TARGET_MASK) | target)
            });
    }

    pub fn target(&self) -> RtaTarget {
        RtaTarget::unpack(self.requested.load(Ordering::Acquire))
    }

    pub(crate) fn request_for(&self, target: RtaTarget) -> Option<u64> {
        let request = self.requested.load(Ordering::Acquire);
        (target.kind != RtaTargetKind::None && request & TARGET_MASK == target.packed())
            .then_some(request)
    }

    // The audio thread publishes measured data, never the operator's selection.
    pub(crate) fn set_bins(&self, request: u64, bins: &[f32]) {
        self.sequence.fetch_add(1, Ordering::AcqRel);
        for (slot, value) in self.bins.iter().zip(bins.iter()) {
            slot.store(value.to_bits(), Ordering::Relaxed);
        }
        self.published.store(request, Ordering::Relaxed);
        self.sequence.fetch_add(1, Ordering::Release);
    }

    pub fn clear(&self) {
        self.published.store(0, Ordering::Release);
    }

    pub fn snapshot(&self) -> RtaSnapshot {
        let request = self.requested.load(Ordering::Acquire);
        let target = RtaTarget::unpack(request);
        let seq = self.sequence.load(Ordering::Acquire);
        let mut bins = Vec::new();
        if target.kind != RtaTargetKind::None
            && seq & 1 == 0
            && self.published.load(Ordering::Acquire) == request
        {
            bins.extend(
                self.bins
                    .iter()
                    .map(|slot| f32::from_bits(slot.load(Ordering::Relaxed))),
            );
            fence(Ordering::Acquire);
            if self.sequence.load(Ordering::Relaxed) != seq {
                bins.clear();
            }
        }
        RtaSnapshot { target, bins }
    }
}

const DEFAULT_BIN_DB: f32 = -80.0;
