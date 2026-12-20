use crate::{
    app_state::AppState,
    services::effects::{self, Effect, EffectSettings},
};
use tauri::State;

#[tauri::command]
pub fn set_effect_settings(
    state: State<'_, AppState>,
    effect: EffectSettings,
) -> Result<(), String> {
    effects::set_effect(state.inner(), effect)
}

#[tauri::command]
pub fn prepare_effect_bus(
    state: State<'_, AppState>,
    effect: Effect,
    bus_index: usize,
) -> Result<(), String> {
    effects::prepare_effect_bus(state.inner(), effect, bus_index)
}

#[tauri::command]
pub fn apply_effect_tone(
    state: State<'_, AppState>,
    expected: EffectSettings,
    change: effects::Tone,
) -> Result<(), String> {
    effects::apply_effect_tone(state.inner(), expected, change)
}
