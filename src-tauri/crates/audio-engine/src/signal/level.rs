use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicU32, Ordering};

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct LevelReading {
    pub peak: f32,
    pub rms: f32,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub struct StereoLevelReading {
    pub left: LevelReading,
    pub right: LevelReading,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct LevelSnapshot {
    pub channels: Vec<LevelReading>,
    pub post_fader_channels: Vec<LevelReading>,
    pub buses: Vec<LevelReading>,
    pub master: StereoLevelReading,
}

pub struct LevelState {
    channel_peaks: Vec<AtomicU32>,
    channel_rms: Vec<AtomicU32>,
    channel_post_fader_peaks: Vec<AtomicU32>,
    channel_post_fader_rms: Vec<AtomicU32>,
    bus_peaks: Vec<AtomicU32>,
    bus_rms: Vec<AtomicU32>,
    master_left_peak: AtomicU32,
    master_left_rms: AtomicU32,
    master_right_peak: AtomicU32,
    master_right_rms: AtomicU32,
}

impl LevelState {
    pub fn new(channel_count: usize, bus_count: usize) -> Self {
        Self {
            channel_peaks: (0..channel_count)
                .map(|_| AtomicU32::new(0.0_f32.to_bits()))
                .collect(),
            channel_rms: (0..channel_count)
                .map(|_| AtomicU32::new(0.0_f32.to_bits()))
                .collect(),
            channel_post_fader_peaks: (0..channel_count)
                .map(|_| AtomicU32::new(0.0_f32.to_bits()))
                .collect(),
            channel_post_fader_rms: (0..channel_count)
                .map(|_| AtomicU32::new(0.0_f32.to_bits()))
                .collect(),
            bus_peaks: (0..bus_count)
                .map(|_| AtomicU32::new(0.0_f32.to_bits()))
                .collect(),
            bus_rms: (0..bus_count)
                .map(|_| AtomicU32::new(0.0_f32.to_bits()))
                .collect(),
            master_left_peak: AtomicU32::new(0.0_f32.to_bits()),
            master_left_rms: AtomicU32::new(0.0_f32.to_bits()),
            master_right_peak: AtomicU32::new(0.0_f32.to_bits()),
            master_right_rms: AtomicU32::new(0.0_f32.to_bits()),
        }
    }

    pub fn set_channel(&self, index: usize, peak: f32, rms: f32) {
        if let (Some(peak_slot), Some(rms_slot)) =
            (self.channel_peaks.get(index), self.channel_rms.get(index))
        {
            peak_slot.store(peak.to_bits(), Ordering::Relaxed);
            rms_slot.store(rms.to_bits(), Ordering::Relaxed);
        }
    }

    pub fn set_master(&self, left_peak: f32, left_rms: f32, right_peak: f32, right_rms: f32) {
        self.master_left_peak
            .store(left_peak.to_bits(), Ordering::Relaxed);
        self.master_left_rms
            .store(left_rms.to_bits(), Ordering::Relaxed);
        self.master_right_peak
            .store(right_peak.to_bits(), Ordering::Relaxed);
        self.master_right_rms
            .store(right_rms.to_bits(), Ordering::Relaxed);
    }

    pub fn set_bus(&self, index: usize, peak: f32, rms: f32) {
        if let (Some(peak_slot), Some(rms_slot)) =
            (self.bus_peaks.get(index), self.bus_rms.get(index))
        {
            peak_slot.store(peak.to_bits(), Ordering::Relaxed);
            rms_slot.store(rms.to_bits(), Ordering::Relaxed);
        }
    }

    pub fn set_channel_post_fader(&self, index: usize, peak: f32, rms: f32) {
        if let (Some(peak_slot), Some(rms_slot)) = (
            self.channel_post_fader_peaks.get(index),
            self.channel_post_fader_rms.get(index),
        ) {
            peak_slot.store(peak.to_bits(), Ordering::Relaxed);
            rms_slot.store(rms.to_bits(), Ordering::Relaxed);
        }
    }

    pub fn clear(&self) {
        for (peak, rms) in self.channel_peaks.iter().zip(self.channel_rms.iter()) {
            peak.store(0.0_f32.to_bits(), Ordering::Relaxed);
            rms.store(0.0_f32.to_bits(), Ordering::Relaxed);
        }

        for (peak, rms) in self
            .channel_post_fader_peaks
            .iter()
            .zip(self.channel_post_fader_rms.iter())
        {
            peak.store(0.0_f32.to_bits(), Ordering::Relaxed);
            rms.store(0.0_f32.to_bits(), Ordering::Relaxed);
        }

        for (peak, rms) in self.bus_peaks.iter().zip(self.bus_rms.iter()) {
            peak.store(0.0_f32.to_bits(), Ordering::Relaxed);
            rms.store(0.0_f32.to_bits(), Ordering::Relaxed);
        }

        self.master_left_peak
            .store(0.0_f32.to_bits(), Ordering::Relaxed);
        self.master_left_rms
            .store(0.0_f32.to_bits(), Ordering::Relaxed);
        self.master_right_peak
            .store(0.0_f32.to_bits(), Ordering::Relaxed);
        self.master_right_rms
            .store(0.0_f32.to_bits(), Ordering::Relaxed);
    }

    pub fn snapshot(&self) -> LevelSnapshot {
        let mut channels = Vec::with_capacity(self.channel_peaks.len());

        for index in 0..self.channel_peaks.len() {
            let peak = f32::from_bits(self.channel_peaks[index].load(Ordering::Relaxed));
            let rms = f32::from_bits(self.channel_rms[index].load(Ordering::Relaxed));
            channels.push(LevelReading { peak, rms });
        }

        let mut post_fader_channels = Vec::with_capacity(self.channel_post_fader_peaks.len());

        for index in 0..self.channel_post_fader_peaks.len() {
            let peak = f32::from_bits(self.channel_post_fader_peaks[index].load(Ordering::Relaxed));
            let rms = f32::from_bits(self.channel_post_fader_rms[index].load(Ordering::Relaxed));
            post_fader_channels.push(LevelReading { peak, rms });
        }

        let mut buses = Vec::with_capacity(self.bus_peaks.len());

        for index in 0..self.bus_peaks.len() {
            let peak = f32::from_bits(self.bus_peaks[index].load(Ordering::Relaxed));
            let rms = f32::from_bits(self.bus_rms[index].load(Ordering::Relaxed));
            buses.push(LevelReading { peak, rms });
        }

        let master = StereoLevelReading {
            left: LevelReading {
                peak: f32::from_bits(self.master_left_peak.load(Ordering::Relaxed)),
                rms: f32::from_bits(self.master_left_rms.load(Ordering::Relaxed)),
            },
            right: LevelReading {
                peak: f32::from_bits(self.master_right_peak.load(Ordering::Relaxed)),
                rms: f32::from_bits(self.master_right_rms.load(Ordering::Relaxed)),
            },
        };
        LevelSnapshot {
            channels,
            post_fader_channels,
            buses,
            master,
        }
    }
}
