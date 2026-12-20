use tauri::State;

use crate::app_state::AppState;
use crate::linking::LinkingSnapshot;
use crate::services;

#[tauri::command]
pub fn get_linking_snapshot(state: State<'_, AppState>) -> Result<LinkingSnapshot, String> {
    services::linking::get_linking_snapshot(state.inner())
}

#[tauri::command]
pub fn set_channel_linked(
    state: State<'_, AppState>,
    channel_index: usize,
    linked: bool,
) -> Result<(), String> {
    services::linking::set_channel_linked(state.inner(), channel_index, linked)
}

#[tauri::command]
pub fn set_bus_linked(
    state: State<'_, AppState>,
    bus_index: usize,
    linked: bool,
) -> Result<(), String> {
    services::linking::set_bus_linked(state.inner(), bus_index, linked)
}
