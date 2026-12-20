use mxyzptlk_audio_engine::EqBandType;

use crate::app_state::AppState;

pub fn set_channel_eq_band_enabled(
    state: &AppState,
    channel_index: usize,
    band_index: usize,
    enabled: bool,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    let band = channel
        .eq_band(band_index)
        .ok_or_else(|| format!("eq band index out of range: {band_index}"))?;
    band.set_enabled(enabled);
    Ok(())
}

pub fn set_channel_eq_band_type(
    state: &AppState,
    channel_index: usize,
    band_index: usize,
    band_type: EqBandType,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    let band = channel
        .eq_band(band_index)
        .ok_or_else(|| format!("eq band index out of range: {band_index}"))?;
    band.set_band_type(band_type);
    Ok(())
}

pub fn set_channel_eq_band_frequency_hz(
    state: &AppState,
    channel_index: usize,
    band_index: usize,
    frequency_hz: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    let band = channel
        .eq_band(band_index)
        .ok_or_else(|| format!("eq band index out of range: {band_index}"))?;
    band.set_frequency_hz(frequency_hz);
    Ok(())
}

pub fn set_channel_eq_band_gain_db(
    state: &AppState,
    channel_index: usize,
    band_index: usize,
    gain_db: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    let band = channel
        .eq_band(band_index)
        .ok_or_else(|| format!("eq band index out of range: {band_index}"))?;
    band.set_gain_db(gain_db);
    Ok(())
}

pub fn set_channel_eq_band_q(
    state: &AppState,
    channel_index: usize,
    band_index: usize,
    q: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    let band = channel
        .eq_band(band_index)
        .ok_or_else(|| format!("eq band index out of range: {band_index}"))?;
    band.set_q(q);
    Ok(())
}

pub fn set_bus_eq_band_enabled(
    state: &AppState,
    bus_index: usize,
    band_index: usize,
    enabled: bool,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    let band = bus
        .eq_band(band_index)
        .ok_or_else(|| format!("eq band index out of range: {band_index}"))?;
    band.set_enabled(enabled);
    Ok(())
}

pub fn set_bus_eq_band_type(
    state: &AppState,
    bus_index: usize,
    band_index: usize,
    band_type: EqBandType,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    let band = bus
        .eq_band(band_index)
        .ok_or_else(|| format!("eq band index out of range: {band_index}"))?;
    band.set_band_type(band_type);
    Ok(())
}

pub fn set_bus_eq_band_frequency_hz(
    state: &AppState,
    bus_index: usize,
    band_index: usize,
    frequency_hz: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    let band = bus
        .eq_band(band_index)
        .ok_or_else(|| format!("eq band index out of range: {band_index}"))?;
    band.set_frequency_hz(frequency_hz);
    Ok(())
}

pub fn set_bus_eq_band_gain_db(
    state: &AppState,
    bus_index: usize,
    band_index: usize,
    gain_db: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    let band = bus
        .eq_band(band_index)
        .ok_or_else(|| format!("eq band index out of range: {band_index}"))?;
    band.set_gain_db(gain_db);
    Ok(())
}

pub fn set_bus_eq_band_q(
    state: &AppState,
    bus_index: usize,
    band_index: usize,
    q: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    let band = bus
        .eq_band(band_index)
        .ok_or_else(|| format!("eq band index out of range: {band_index}"))?;
    band.set_q(q);
    Ok(())
}
