use mxyzptlk_audio_engine::{
    BusId, BusType, ChannelSource, RoutingSnapshot, SendTapPoint, StripColor, StripIcon,
};

use crate::app_state::AppState;
use crate::services::linking;

pub fn get_routing_snapshot(state: &AppState) -> RoutingSnapshot {
    let routing = state.engine.routing.read().expect("routing lock poisoned");
    routing.snapshot()
}

pub fn set_route_to_master(
    state: &AppState,
    channel_index: usize,
    to_master: bool,
) -> Result<(), String> {
    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_route_to_master(channel_index, to_master)?;

    if let Some(partner_index) = linking::linked_channel_partner(state, channel_index) {
        routing.set_route_to_master(partner_index, to_master)?;
    }

    Ok(())
}

pub fn set_channel_source(
    state: &AppState,
    channel_index: usize,
    source: ChannelSource,
) -> Result<(), String> {
    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_channel_source(channel_index, source)
}

pub fn set_channel_name(
    state: &AppState,
    channel_index: usize,
    name: String,
) -> Result<(), String> {
    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_channel_name(channel_index, name)
}

pub fn set_channel_color(
    state: &AppState,
    channel_index: usize,
    color: StripColor,
) -> Result<(), String> {
    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_channel_color(channel_index, color)
}

pub fn set_channel_icon(
    state: &AppState,
    channel_index: usize,
    icon: StripIcon,
) -> Result<(), String> {
    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_channel_icon(channel_index, icon)
}

pub fn set_send_enabled(
    state: &AppState,
    channel_index: usize,
    bus_index: usize,
    enabled: bool,
) -> Result<(), String> {
    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_send_enabled(channel_index, BusId(bus_index), enabled)
}

pub fn set_send_tap_point(
    state: &AppState,
    channel_index: usize,
    bus_index: usize,
    tap_point: SendTapPoint,
) -> Result<(), String> {
    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_send_tap_point(channel_index, BusId(bus_index), tap_point)
}

pub fn set_send_level(
    state: &AppState,
    channel_index: usize,
    bus_index: usize,
    level: f32,
) -> Result<(), String> {
    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_send_level(channel_index, BusId(bus_index), level)
}

pub fn set_bus_name(state: &AppState, bus_index: usize, name: String) -> Result<(), String> {
    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_bus_name(BusId(bus_index), name)
}

pub fn set_bus_color(state: &AppState, bus_index: usize, color: StripColor) -> Result<(), String> {
    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_bus_color(BusId(bus_index), color)
}

pub fn set_bus_icon(state: &AppState, bus_index: usize, icon: StripIcon) -> Result<(), String> {
    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_bus_icon(BusId(bus_index), icon)
}

pub fn set_bus_type(state: &AppState, bus_index: usize, bus_type: BusType) -> Result<(), String> {
    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_bus_type(BusId(bus_index), bus_type)
}

pub fn set_bus_to_master(
    state: &AppState,
    bus_index: usize,
    to_master: bool,
) -> Result<(), String> {
    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_bus_to_master(BusId(bus_index), to_master)?;

    if let Some(partner_index) = linking::linked_bus_partner(state, bus_index) {
        routing.set_bus_to_master(BusId(partner_index), to_master)?;
    }

    Ok(())
}
