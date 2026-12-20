use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicU32, Ordering};

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct LimiterReductionSnapshot {
    pub master_reduction_db: f32,
}

pub struct LimiterReductionState {
    master_reduction_db: AtomicU32,
}

impl LimiterReductionState {
    pub fn new() -> Self {
        Self {
            master_reduction_db: AtomicU32::new(0.0_f32.to_bits()),
        }
    }

    pub fn set_master_reduction_db(&self, reduction_db: f32) {
        self.master_reduction_db
            .store(reduction_db.to_bits(), Ordering::Relaxed);
    }

    pub fn snapshot(&self) -> LimiterReductionSnapshot {
        LimiterReductionSnapshot {
            master_reduction_db: f32::from_bits(self.master_reduction_db.load(Ordering::Relaxed)),
        }
    }
}

impl Default for LimiterReductionState {
    fn default() -> Self {
        Self::new()
    }
}
