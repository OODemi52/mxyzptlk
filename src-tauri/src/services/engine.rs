use mxyzptlk_audio_engine::{EngineStateSnapshot, RtaTargetKind, SignalSnapshot};

use crate::app_state::AppState;
use mxyzptlk_audio_engine::signal::details::MeterView;

pub fn get_engine_state(state: &AppState) -> EngineStateSnapshot {
    EngineStateSnapshot::from_params(state.engine.configuration, &state.engine.parameters)
}

pub fn get_signal_snapshot(state: &AppState) -> SignalSnapshot {
    state.engine.signal_state.snapshot()
}

pub fn set_meter_view(state: &AppState, view: MeterView) {
    state.engine.signal_state.details.set_view(view);
}

pub fn set_rta_target(
    state: &AppState,
    kind: RtaTargetKind,
    index: Option<u32>,
) -> Result<(), String> {
    let idx = match kind {
        RtaTargetKind::None | RtaTargetKind::Master => 0,
        RtaTargetKind::Channel => {
            let idx = index.ok_or_else(|| "channel RTA target requires an index".to_string())?;
            if idx as usize >= state.engine.configuration.channel_count {
                return Err(format!("channel RTA target out of range: {idx}"));
            }
            idx
        }
        RtaTargetKind::Bus => {
            let idx = index.ok_or_else(|| "bus RTA target requires an index".to_string())?;
            if idx as usize >= state.engine.configuration.bus_count {
                return Err(format!("bus RTA target out of range: {idx}"));
            }
            idx
        }
    };
    state.engine.signal_state.rta.set_target(kind, idx);
    Ok(())
}
