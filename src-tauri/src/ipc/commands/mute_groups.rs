use tauri::State;

use crate::app_state::AppState;
use crate::mute_groups::MuteGroupsSnapshot;
use crate::services;

#[tauri::command]
pub fn get_mute_groups_snapshot(state: State<'_, AppState>) -> Result<MuteGroupsSnapshot, String> {
    services::mute_groups::get_mute_groups_snapshot(state.inner())
}

#[tauri::command]
pub fn set_mute_group_name(
    state: State<'_, AppState>,
    group_index: usize,
    name: String,
) -> Result<(), String> {
    services::mute_groups::set_mute_group_name(state.inner(), group_index, name)
}

#[tauri::command]
pub fn set_mute_group_active(
    state: State<'_, AppState>,
    group_index: usize,
    active: bool,
) -> Result<(), String> {
    services::mute_groups::set_mute_group_active(state.inner(), group_index, active)
}

#[tauri::command]
pub fn set_mute_group_channel_member(
    state: State<'_, AppState>,
    group_index: usize,
    channel_index: usize,
    member: bool,
) -> Result<(), String> {
    services::mute_groups::set_mute_group_channel_member(
        state.inner(),
        group_index,
        channel_index,
        member,
    )
}

#[tauri::command]
pub fn set_mute_group_bus_member(
    state: State<'_, AppState>,
    group_index: usize,
    bus_index: usize,
    member: bool,
) -> Result<(), String> {
    services::mute_groups::set_mute_group_bus_member(state.inner(), group_index, bus_index, member)
}
