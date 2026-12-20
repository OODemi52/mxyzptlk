use crate::app_state::AppState;
use crate::services::linking;
use mxyzptlk_audio_engine::SoloMode;

pub fn set_channel_gain_db(
    state: &AppState,
    channel_index: usize,
    gain_db: f32,
) -> Result<(), String> {
    let gain_linear = db_to_linear(gain_db);
    set_linked_channel_param(state, channel_index, |channel| {
        channel.set_gain_linear(gain_linear);
    })?;
    Ok(())
}

pub fn set_channel_input_gain_db(
    state: &AppState,
    channel_index: usize,
    gain_db: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.set_input_gain_linear(db_to_linear(gain_db));
    Ok(())
}

pub fn set_channel_solo(state: &AppState, channel_index: usize, solo: bool) -> Result<(), String> {
    set_linked_channel_param(state, channel_index, |channel| {
        channel.set_solo(solo);
    })?;
    Ok(())
}

pub fn clear_solos(state: &AppState) -> Result<(), String> {
    for channel in state.engine.parameters.channels() {
        channel.set_solo(false);
    }

    for bus in state.engine.parameters.buses() {
        bus.set_solo(false);
    }

    Ok(())
}

pub fn set_solo_mode(state: &AppState, mode: SoloMode) -> Result<(), String> {
    state.engine.parameters.monitor().set_solo_mode(mode);
    Ok(())
}

pub fn set_monitor_gain_db(state: &AppState, gain_db: f32) -> Result<(), String> {
    state
        .engine
        .parameters
        .monitor()
        .set_gain_linear(db_to_linear(gain_db));
    Ok(())
}

pub fn set_monitor_mute(state: &AppState, muted: bool) -> Result<(), String> {
    state.engine.parameters.monitor().set_muted(muted);
    Ok(())
}

pub fn set_channel_mute(state: &AppState, channel_index: usize, muted: bool) -> Result<(), String> {
    set_linked_channel_param(state, channel_index, |channel| {
        channel.set_muted(muted);
    })?;
    Ok(())
}

pub fn set_channel_pan(state: &AppState, channel_index: usize, pan: f32) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.set_pan(pan);
    Ok(())
}

pub fn set_channel_polarity_inverted(
    state: &AppState,
    channel_index: usize,
    inverted: bool,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.set_polarity_inverted(inverted);
    Ok(())
}

pub fn set_master_gain_db(state: &AppState, gain_db: f32) -> Result<(), String> {
    state
        .engine
        .parameters
        .master()
        .set_gain_linear(db_to_linear(gain_db));
    Ok(())
}

pub fn set_master_mute(state: &AppState, muted: bool) -> Result<(), String> {
    state.engine.parameters.master().set_muted(muted);
    Ok(())
}

pub fn set_master_limiter_threshold_db(state: &AppState, threshold_db: f32) -> Result<(), String> {
    state
        .engine
        .parameters
        .master()
        .set_limiter_threshold_db(threshold_db);
    Ok(())
}

pub fn set_bus_gain_db(state: &AppState, bus_index: usize, gain_db: f32) -> Result<(), String> {
    let gain_linear = db_to_linear(gain_db);
    set_linked_bus_param(state, bus_index, |bus| {
        bus.set_gain_linear(gain_linear);
    })?;
    Ok(())
}

pub fn set_bus_mute(state: &AppState, bus_index: usize, muted: bool) -> Result<(), String> {
    set_linked_bus_param(state, bus_index, |bus| {
        bus.set_muted(muted);
    })?;
    Ok(())
}

pub fn set_bus_solo(state: &AppState, bus_index: usize, solo: bool) -> Result<(), String> {
    set_linked_bus_param(state, bus_index, |bus| {
        bus.set_solo(solo);
    })?;
    Ok(())
}

pub fn set_bus_pan(state: &AppState, bus_index: usize, pan: f32) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.set_pan(pan);
    Ok(())
}

pub fn set_bus_polarity_inverted(
    state: &AppState,
    bus_index: usize,
    inverted: bool,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.set_polarity_inverted(inverted);
    Ok(())
}

fn db_to_linear(db: f32) -> f32 {
    10.0_f32.powf(db / 20.0)
}

fn set_linked_channel_param(
    state: &AppState,
    channel_index: usize,
    apply: impl Fn(&mxyzptlk_audio_engine::ChannelParameters),
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    apply(channel);

    if let Some(partner_index) = linking::linked_channel_partner(state, channel_index) {
        let partner = state
            .engine
            .parameters
            .channel(partner_index)
            .ok_or_else(|| format!("channel index out of range: {partner_index}"))?;
        apply(partner);
    }

    Ok(())
}

fn set_linked_bus_param(
    state: &AppState,
    bus_index: usize,
    apply: impl Fn(&mxyzptlk_audio_engine::BusParameters),
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    apply(bus);

    if let Some(partner_index) = linking::linked_bus_partner(state, bus_index) {
        let partner = state
            .engine
            .parameters
            .bus(partner_index)
            .ok_or_else(|| format!("bus index out of range: {partner_index}"))?;
        apply(partner);
    }

    Ok(())
}
