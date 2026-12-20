//! Extra metering taps for the visible I/O or effects page. The audio thread
//! writes only preallocated peak cells. A UI read collects the peaks since its
//! previous poll so a short transient between two display frames is retained.
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicU32, AtomicU8, Ordering};

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
#[repr(u8)]
pub enum MeterView {
    Off,
    Io,
    Fx,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum MeterDetails {
    Io {
        inputs: Vec<f32>,
        program: [f32; 2],
        monitor: [f32; 2],
    },
    Fx {
        reverb: [f32; 2],
        delay: [f32; 2],
        chorus: [f32; 2],
    },
}

pub struct DetailMeters {
    view: AtomicU8,
    inputs: Vec<AtomicU32>,
    program: [AtomicU32; 2],
    monitor: [AtomicU32; 2],
    reverb: [AtomicU32; 2],
    delay: [AtomicU32; 2],
    chorus: [AtomicU32; 2],
}

impl DetailMeters {
    pub(super) fn new(input_count: usize) -> Self {
        Self {
            view: AtomicU8::new(MeterView::Off as u8),
            inputs: (0..input_count).map(|_| AtomicU32::new(0)).collect(),
            program: Default::default(),
            monitor: Default::default(),
            reverb: Default::default(),
            delay: Default::default(),
            chorus: Default::default(),
        }
    }

    pub fn set_view(&self, view: MeterView) {
        if self.view() == view {
            return;
        }
        self.clear();
        self.view.store(view as u8, Ordering::Release);
    }

    pub(crate) fn clear(&self) {
        for peak in self
            .inputs
            .iter()
            .chain(&self.program)
            .chain(&self.monitor)
            .chain(&self.reverb)
            .chain(&self.delay)
            .chain(&self.chorus)
        {
            peak.store(0, Ordering::Relaxed);
        }
    }

    pub(crate) fn view(&self) -> MeterView {
        match self.view.load(Ordering::Acquire) {
            value if value == MeterView::Io as u8 => MeterView::Io,
            value if value == MeterView::Fx as u8 => MeterView::Fx,
            _ => MeterView::Off,
        }
    }

    pub(crate) fn publish_io(&self, inputs: &[f32], program: &[f32], monitor: &[f32]) {
        publish(&self.inputs, inputs);
        publish(&self.program, &interleaved_peaks(program));
        publish(&self.monitor, &interleaved_peaks(monitor));
    }

    pub(crate) fn publish_fx(&self, reverb: [f32; 2], delay: [f32; 2], chorus: [f32; 2]) {
        publish(&self.reverb, &reverb);
        publish(&self.delay, &delay);
        publish(&self.chorus, &chorus);
    }

    pub(super) fn snapshot(&self) -> Option<MeterDetails> {
        match self.view() {
            MeterView::Off => None,
            MeterView::Io => Some(MeterDetails::Io {
                inputs: self.inputs.iter().map(take_peak).collect(),
                program: self.program.each_ref().map(take_peak),
                monitor: self.monitor.each_ref().map(take_peak),
            }),
            MeterView::Fx => Some(MeterDetails::Fx {
                reverb: self.reverb.each_ref().map(take_peak),
                delay: self.delay.each_ref().map(take_peak),
                chorus: self.chorus.each_ref().map(take_peak),
            }),
        }
    }
}

fn take_peak(peak: &AtomicU32) -> f32 {
    f32::from_bits(peak.swap(0, Ordering::Relaxed))
}

fn publish(slots: &[AtomicU32], peaks: &[f32]) {
    for (slot, peak) in slots.iter().zip(peaks) {
        // Finite positive floats have the same ordering as their unsigned bits.
        if *peak > 0.0 && peak.is_finite() {
            slot.fetch_max(peak.to_bits(), Ordering::Relaxed);
        }
    }
}

fn interleaved_peaks(samples: &[f32]) -> [f32; 2] {
    let mut peaks = [0.0_f32; 2];
    for &[left, right] in samples.as_chunks::<2>().0 {
        peaks[0] = peaks[0].max(left.abs());
        peaks[1] = peaks[1].max(right.abs());
    }
    peaks
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn details_accumulate_between_reads_and_clear_on_view_changes() {
        let meters = DetailMeters::new(3);
        assert!(meters.snapshot().is_none());
        meters.set_view(MeterView::Io);
        meters.publish_io(&[0.8, 0.2], &[0.3, -0.2, -0.4, 0.1], &[0.1, -0.2]);
        meters.publish_io(&[0.5, 0.4], &[-0.2, 0.3], &[0.0, 0.0]);
        let Some(MeterDetails::Io {
            inputs,
            program,
            monitor,
        }) = meters.snapshot()
        else {
            panic!()
        };
        assert_eq!(inputs, [0.8, 0.4, 0.0]);
        assert_eq!(program, [0.4, 0.3]);
        assert_eq!(monitor, [0.1, 0.2]);
        let Some(MeterDetails::Io {
            inputs,
            program,
            monitor,
        }) = meters.snapshot()
        else {
            panic!()
        };
        assert_eq!(inputs, [0.0; 3]);
        assert_eq!(program, [0.0; 2]);
        assert_eq!(monitor, [0.0; 2]);
        meters.set_view(MeterView::Fx);
        meters.publish_fx([0.1, 0.2], [0.3, 0.4], [0.5, 0.6]);
        meters.set_view(MeterView::Off);
        assert!(meters.snapshot().is_none());
        meters.set_view(MeterView::Fx);
        let Some(MeterDetails::Fx {
            reverb,
            delay,
            chorus,
        }) = meters.snapshot()
        else {
            panic!()
        };
        assert_eq!([reverb, delay, chorus], [[0.0; 2]; 3]);
    }
}
