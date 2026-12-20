use mxyzptlk_audio_engine::CompressorDetectorMode;

use crate::app_state::AppState;

pub fn set_channel_compressor_enabled(
    state: &AppState,
    channel_index: usize,
    enabled: bool,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.compressor().set_enabled(enabled);
    Ok(())
}

pub fn set_channel_compressor_threshold_db(
    state: &AppState,
    channel_index: usize,
    threshold_db: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.compressor().set_threshold_db(threshold_db);
    Ok(())
}

pub fn set_channel_compressor_ratio(
    state: &AppState,
    channel_index: usize,
    ratio: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.compressor().set_ratio(ratio);
    Ok(())
}

pub fn set_channel_compressor_attack_ms(
    state: &AppState,
    channel_index: usize,
    attack_ms: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.compressor().set_attack_ms(attack_ms);
    Ok(())
}

pub fn set_channel_compressor_release_ms(
    state: &AppState,
    channel_index: usize,
    release_ms: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.compressor().set_release_ms(release_ms);
    Ok(())
}

pub fn set_channel_compressor_makeup_db(
    state: &AppState,
    channel_index: usize,
    makeup_db: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.compressor().set_makeup_db(makeup_db);
    Ok(())
}

pub fn set_channel_compressor_detector_mode(
    state: &AppState,
    channel_index: usize,
    detector_mode: CompressorDetectorMode,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.compressor().set_detector_mode(detector_mode);
    Ok(())
}

pub fn set_channel_compressor_knee_db(
    state: &AppState,
    channel_index: usize,
    knee_db: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.compressor().set_knee_db(knee_db);
    Ok(())
}

pub fn set_channel_compressor_sidechain_hpf_hz(
    state: &AppState,
    channel_index: usize,
    frequency_hz: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.compressor().set_sidechain_hpf_hz(frequency_hz);
    Ok(())
}

pub fn set_channel_expander_enabled(
    state: &AppState,
    channel_index: usize,
    enabled: bool,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.expander().set_enabled(enabled);
    Ok(())
}

pub fn set_channel_expander_threshold_db(
    state: &AppState,
    channel_index: usize,
    threshold_db: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.expander().set_threshold_db(threshold_db);
    Ok(())
}

pub fn set_channel_expander_ratio(
    state: &AppState,
    channel_index: usize,
    ratio: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.expander().set_ratio(ratio);
    Ok(())
}

pub fn set_channel_expander_attack_ms(
    state: &AppState,
    channel_index: usize,
    attack_ms: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.expander().set_attack_ms(attack_ms);
    Ok(())
}

pub fn set_channel_expander_hold_ms(
    state: &AppState,
    channel_index: usize,
    hold_ms: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.expander().set_hold_ms(hold_ms);
    Ok(())
}

pub fn set_channel_expander_release_ms(
    state: &AppState,
    channel_index: usize,
    release_ms: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.expander().set_release_ms(release_ms);
    Ok(())
}

pub fn set_channel_expander_range_db(
    state: &AppState,
    channel_index: usize,
    range_db: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.expander().set_range_db(range_db);
    Ok(())
}

pub fn set_channel_expander_detector_mode(
    state: &AppState,
    channel_index: usize,
    detector_mode: CompressorDetectorMode,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.expander().set_detector_mode(detector_mode);
    Ok(())
}

pub fn set_channel_expander_sidechain_hpf_hz(
    state: &AppState,
    channel_index: usize,
    frequency_hz: f32,
) -> Result<(), String> {
    let channel = state
        .engine
        .parameters
        .channel(channel_index)
        .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
    channel.expander().set_sidechain_hpf_hz(frequency_hz);
    Ok(())
}

pub fn set_bus_compressor_enabled(
    state: &AppState,
    bus_index: usize,
    enabled: bool,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.compressor().set_enabled(enabled);
    Ok(())
}

pub fn set_bus_compressor_threshold_db(
    state: &AppState,
    bus_index: usize,
    threshold_db: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.compressor().set_threshold_db(threshold_db);
    Ok(())
}

pub fn set_bus_compressor_ratio(
    state: &AppState,
    bus_index: usize,
    ratio: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.compressor().set_ratio(ratio);
    Ok(())
}

pub fn set_bus_compressor_attack_ms(
    state: &AppState,
    bus_index: usize,
    attack_ms: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.compressor().set_attack_ms(attack_ms);
    Ok(())
}

pub fn set_bus_compressor_release_ms(
    state: &AppState,
    bus_index: usize,
    release_ms: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.compressor().set_release_ms(release_ms);
    Ok(())
}

pub fn set_bus_compressor_makeup_db(
    state: &AppState,
    bus_index: usize,
    makeup_db: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.compressor().set_makeup_db(makeup_db);
    Ok(())
}

pub fn set_bus_compressor_detector_mode(
    state: &AppState,
    bus_index: usize,
    detector_mode: CompressorDetectorMode,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.compressor().set_detector_mode(detector_mode);
    Ok(())
}

pub fn set_bus_compressor_knee_db(
    state: &AppState,
    bus_index: usize,
    knee_db: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.compressor().set_knee_db(knee_db);
    Ok(())
}

pub fn set_bus_compressor_sidechain_hpf_hz(
    state: &AppState,
    bus_index: usize,
    frequency_hz: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.compressor().set_sidechain_hpf_hz(frequency_hz);
    Ok(())
}

pub fn set_bus_expander_enabled(
    state: &AppState,
    bus_index: usize,
    enabled: bool,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.expander().set_enabled(enabled);
    Ok(())
}

pub fn set_bus_expander_threshold_db(
    state: &AppState,
    bus_index: usize,
    threshold_db: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.expander().set_threshold_db(threshold_db);
    Ok(())
}

pub fn set_bus_expander_ratio(
    state: &AppState,
    bus_index: usize,
    ratio: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.expander().set_ratio(ratio);
    Ok(())
}

pub fn set_bus_expander_attack_ms(
    state: &AppState,
    bus_index: usize,
    attack_ms: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.expander().set_attack_ms(attack_ms);
    Ok(())
}

pub fn set_bus_expander_hold_ms(
    state: &AppState,
    bus_index: usize,
    hold_ms: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.expander().set_hold_ms(hold_ms);
    Ok(())
}

pub fn set_bus_expander_release_ms(
    state: &AppState,
    bus_index: usize,
    release_ms: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.expander().set_release_ms(release_ms);
    Ok(())
}

pub fn set_bus_expander_range_db(
    state: &AppState,
    bus_index: usize,
    range_db: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.expander().set_range_db(range_db);
    Ok(())
}

pub fn set_bus_expander_detector_mode(
    state: &AppState,
    bus_index: usize,
    detector_mode: CompressorDetectorMode,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.expander().set_detector_mode(detector_mode);
    Ok(())
}

pub fn set_bus_expander_sidechain_hpf_hz(
    state: &AppState,
    bus_index: usize,
    frequency_hz: f32,
) -> Result<(), String> {
    let bus = state
        .engine
        .parameters
        .bus(bus_index)
        .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
    bus.expander().set_sidechain_hpf_hz(frequency_hz);
    Ok(())
}
