use crate::app_state::AppState;
use crate::mute_groups::MuteGroupsSnapshot;

pub fn get_mute_groups_snapshot(state: &AppState) -> Result<MuteGroupsSnapshot, String> {
    let mute_groups = state
        .mute_groups
        .lock()
        .map_err(|_| "mute groups lock poisoned".to_string())?;
    Ok(mute_groups.snapshot())
}

pub fn set_mute_group_name(
    state: &AppState,
    group_index: usize,
    name: String,
) -> Result<(), String> {
    let mut mute_groups = state
        .mute_groups
        .lock()
        .map_err(|_| "mute groups lock poisoned".to_string())?;
    mute_groups.set_name(group_index, name)
}

pub fn set_mute_group_active(
    state: &AppState,
    group_index: usize,
    active: bool,
) -> Result<(), String> {
    {
        let mut mute_groups = state
            .mute_groups
            .lock()
            .map_err(|_| "mute groups lock poisoned".to_string())?;
        mute_groups.set_active(group_index, active)?;
    }
    recompute_effective_group_mutes(state);
    Ok(())
}

pub fn set_mute_group_channel_member(
    state: &AppState,
    group_index: usize,
    channel_index: usize,
    member: bool,
) -> Result<(), String> {
    {
        let mut mute_groups = state
            .mute_groups
            .lock()
            .map_err(|_| "mute groups lock poisoned".to_string())?;
        mute_groups.set_channel_member(group_index, channel_index, member)?;
    }
    recompute_effective_group_mutes(state);
    Ok(())
}

pub fn set_mute_group_bus_member(
    state: &AppState,
    group_index: usize,
    bus_index: usize,
    member: bool,
) -> Result<(), String> {
    {
        let mut mute_groups = state
            .mute_groups
            .lock()
            .map_err(|_| "mute groups lock poisoned".to_string())?;
        mute_groups.set_bus_member(group_index, bus_index, member)?;
    }
    recompute_effective_group_mutes(state);
    Ok(())
}

pub fn recompute_effective_group_mutes(state: &AppState) {
    let (channel_mutes, bus_mutes) = {
        let mute_groups = state.mute_groups.lock().expect("mute groups lock poisoned");
        (
            mute_groups.effective_channel_mutes(),
            mute_groups.effective_bus_mutes(),
        )
    };

    for (index, muted) in channel_mutes.into_iter().enumerate() {
        if let Some(channel) = state.engine.parameters.channel(index) {
            channel.set_group_muted(muted);
        }
    }

    for (index, muted) in bus_mutes.into_iter().enumerate() {
        if let Some(bus) = state.engine.parameters.bus(index) {
            bus.set_group_muted(muted);
        }
    }
}
