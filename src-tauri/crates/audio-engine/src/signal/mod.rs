use std::sync::Arc;

pub mod compressor;
pub mod details;
pub mod expander;
pub mod input;
pub mod level;
pub mod limiter;
pub mod rta;

use compressor::{CompressorReductionSnapshot, CompressorReductionState};
use details::{DetailMeters, MeterDetails};
use expander::{ExpanderReductionSnapshot, ExpanderReductionState};
use input::{InputStatusSnapshot, InputStatusState};
use level::{LevelSnapshot, LevelState};
use limiter::{LimiterReductionSnapshot, LimiterReductionState};
use rta::{RtaSnapshot, RtaState};

#[derive(Clone)]
pub struct SignalState {
    pub details: Arc<DetailMeters>,
    pub levels: Arc<LevelState>,
    pub limiter: Arc<LimiterReductionState>,
    pub compressor: Arc<CompressorReductionState>,
    pub expander: Arc<ExpanderReductionState>,
    pub input_status: Arc<InputStatusState>,
    pub rta: Arc<RtaState>,
}

#[derive(Clone, Debug, serde::Serialize, serde::Deserialize)]
pub struct SignalSnapshot {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub details: Option<MeterDetails>,
    pub levels: LevelSnapshot,
    pub limiter: LimiterReductionSnapshot,
    pub compressor: CompressorReductionSnapshot,
    pub expander: ExpanderReductionSnapshot,
    pub input: InputStatusSnapshot,
    pub rta: RtaSnapshot,
}

impl SignalState {
    pub fn new(channel_count: usize, bus_count: usize) -> Self {
        const RTA_BIN_COUNT: usize = 48;

        Self {
            details: Arc::new(DetailMeters::new(channel_count)),
            levels: Arc::new(LevelState::new(channel_count, bus_count)),
            limiter: Arc::new(LimiterReductionState::new()),
            compressor: Arc::new(CompressorReductionState::new(channel_count, bus_count)),
            expander: Arc::new(ExpanderReductionState::new(channel_count, bus_count)),
            input_status: Arc::new(InputStatusState::new()),
            rta: Arc::new(RtaState::new(RTA_BIN_COUNT)),
        }
    }

    pub fn snapshot(&self) -> SignalSnapshot {
        SignalSnapshot {
            details: self.details.snapshot(),
            levels: self.levels.snapshot(),
            limiter: self.limiter.snapshot(),
            compressor: self.compressor.snapshot(),
            expander: self.expander.snapshot(),
            input: self.input_status.snapshot(),
            rta: self.rta.snapshot(),
        }
    }
}
