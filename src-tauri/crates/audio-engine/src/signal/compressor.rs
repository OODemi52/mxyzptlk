use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicU32, Ordering};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CompressorReductionSnapshot {
    pub channels: Vec<f32>,
    pub buses: Vec<f32>,
}

pub struct CompressorReductionState {
    channels: Vec<AtomicU32>,
    buses: Vec<AtomicU32>,
}

impl CompressorReductionState {
    pub fn new(channel_count: usize, bus_count: usize) -> Self {
        Self {
            channels: (0..channel_count)
                .map(|_| AtomicU32::new(0.0_f32.to_bits()))
                .collect(),
            buses: (0..bus_count)
                .map(|_| AtomicU32::new(0.0_f32.to_bits()))
                .collect(),
        }
    }

    pub fn set_channel_reduction_db(&self, index: usize, reduction_db: f32) {
        if let Some(slot) = self.channels.get(index) {
            slot.store(reduction_db.to_bits(), Ordering::Relaxed);
        }
    }

    pub fn set_bus_reduction_db(&self, index: usize, reduction_db: f32) {
        if let Some(slot) = self.buses.get(index) {
            slot.store(reduction_db.to_bits(), Ordering::Relaxed);
        }
    }

    pub fn clear(&self) {
        for slot in self.channels.iter() {
            slot.store(0.0_f32.to_bits(), Ordering::Relaxed);
        }
        for slot in self.buses.iter() {
            slot.store(0.0_f32.to_bits(), Ordering::Relaxed);
        }
    }

    pub fn snapshot(&self) -> CompressorReductionSnapshot {
        let channels = self
            .channels
            .iter()
            .map(|slot| f32::from_bits(slot.load(Ordering::Relaxed)))
            .collect();
        let buses = self
            .buses
            .iter()
            .map(|slot| f32::from_bits(slot.load(Ordering::Relaxed)))
            .collect();
        CompressorReductionSnapshot { channels, buses }
    }
}
