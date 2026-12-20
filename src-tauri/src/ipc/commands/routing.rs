use tauri::State;

use mxyzptlk_audio_engine::{
    BusType, ChannelSource, RoutingSnapshot, SendTapPoint, StripColor, StripIcon,
};

use crate::{app_state::AppState, services};

#[tauri::command]
pub fn get_routing_snapshot(state: State<'_, AppState>) -> RoutingSnapshot {
    services::routing::get_routing_snapshot(state.inner())
}

#[tauri::command]
pub fn set_route_to_master(
    state: State<'_, AppState>,
    channel_index: usize,
    to_master: bool,
) -> Result<(), String> {
    services::routing::set_route_to_master(state.inner(), channel_index, to_master)
}

#[tauri::command]
pub fn set_channel_source(
    state: State<'_, AppState>,
    channel_index: usize,
    source: ChannelSource,
) -> Result<(), String> {
    services::routing::set_channel_source(state.inner(), channel_index, source)
}

#[tauri::command]
pub fn apply_input_patch(
    state: State<'_, AppState>,
    expected_sources: Vec<ChannelSource>,
    sources: Vec<ChannelSource>,
) -> Result<(), String> {
    services::routing::apply_input_patch(state.inner(), &expected_sources, &sources)
}

#[tauri::command]
pub fn set_channel_name(
    state: State<'_, AppState>,
    channel_index: usize,
    name: String,
) -> Result<(), String> {
    services::routing::set_channel_name(state.inner(), channel_index, name)
}

#[tauri::command]
pub fn set_channel_color(
    state: State<'_, AppState>,
    channel_index: usize,
    color: StripColor,
) -> Result<(), String> {
    services::routing::set_channel_color(state.inner(), channel_index, color)
}

#[tauri::command]
pub fn set_channel_icon(
    state: State<'_, AppState>,
    channel_index: usize,
    icon: StripIcon,
) -> Result<(), String> {
    services::routing::set_channel_icon(state.inner(), channel_index, icon)
}

#[tauri::command]
pub fn set_strip_label(
    state: State<'_, AppState>,
    target: services::routing::StripTarget,
    changes: services::routing::StripLabelChanges,
) -> Result<(), String> {
    services::routing::set_strip_label(state.inner(), target, changes)
}

#[tauri::command]
pub fn set_send_enabled(
    state: State<'_, AppState>,
    channel_index: usize,
    bus_index: usize,
    enabled: bool,
) -> Result<(), String> {
    services::routing::set_send_enabled(state.inner(), channel_index, bus_index, enabled)
}

#[tauri::command]
pub fn set_send_tap_point(
    state: State<'_, AppState>,
    channel_index: usize,
    bus_index: usize,
    tap_point: SendTapPoint,
) -> Result<(), String> {
    services::routing::set_send_tap_point(state.inner(), channel_index, bus_index, tap_point)
}

#[tauri::command]
pub fn set_send_level(
    state: State<'_, AppState>,
    channel_index: usize,
    bus_index: usize,
    level: f32,
) -> Result<(), String> {
    services::routing::set_send_level(state.inner(), channel_index, bus_index, level)
}

#[tauri::command]
pub fn set_bus_name(
    state: State<'_, AppState>,
    bus_index: usize,
    name: String,
) -> Result<(), String> {
    services::routing::set_bus_name(state.inner(), bus_index, name)
}

#[tauri::command]
pub fn set_bus_color(
    state: State<'_, AppState>,
    bus_index: usize,
    color: StripColor,
) -> Result<(), String> {
    services::routing::set_bus_color(state.inner(), bus_index, color)
}

#[tauri::command]
pub fn set_bus_icon(
    state: State<'_, AppState>,
    bus_index: usize,
    icon: StripIcon,
) -> Result<(), String> {
    services::routing::set_bus_icon(state.inner(), bus_index, icon)
}

#[tauri::command]
pub fn set_bus_type(
    state: State<'_, AppState>,
    bus_index: usize,
    bus_type: BusType,
) -> Result<(), String> {
    services::routing::set_bus_type(state.inner(), bus_index, bus_type)
}

#[tauri::command]
pub fn set_bus_to_master(
    state: State<'_, AppState>,
    bus_index: usize,
    to_master: bool,
) -> Result<(), String> {
    services::routing::set_bus_to_master(state.inner(), bus_index, to_master)
}
