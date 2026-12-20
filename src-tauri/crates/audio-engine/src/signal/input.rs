use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct InputStatusSnapshot {
    pub connected: bool,
    pub channels: usize,
}

pub struct InputStatusState {
    connected: AtomicBool,
    channels: AtomicU32,
}

impl InputStatusState {
    pub fn new() -> Self {
        Self {
            connected: AtomicBool::new(false),
            channels: AtomicU32::new(0),
        }
    }

    pub fn set_status(&self, connected: bool, channels: usize) {
        self.connected.store(connected, Ordering::Relaxed);
        self.channels.store(channels as u32, Ordering::Relaxed);
    }

    pub fn snapshot(&self) -> InputStatusSnapshot {
        InputStatusSnapshot {
            connected: self.connected.load(Ordering::Relaxed),
            channels: self.channels.load(Ordering::Relaxed) as usize,
        }
    }
}

impl Default for InputStatusState {
    fn default() -> Self {
        Self::new()
    }
}
