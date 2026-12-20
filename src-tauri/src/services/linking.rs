use crate::app_state::AppState;
use crate::linking::LinkingSnapshot;

pub fn get_linking_snapshot(state: &AppState) -> Result<LinkingSnapshot, String> {
    let linking = state
        .linking
        .lock()
        .map_err(|_| "linking lock poisoned".to_string())?;
    Ok(linking.snapshot())
}

pub fn set_channel_linked(
    state: &AppState,
    channel_index: usize,
    linked: bool,
) -> Result<(), String> {
    {
        let mut linking = state
            .linking
            .lock()
            .map_err(|_| "linking lock poisoned".to_string())?;
        linking.set_channel_linked(channel_index, linked)?;
    }

    if linked {
        sync_channel_pair_from_source(state, channel_index)?;
    }

    Ok(())
}

pub fn set_bus_linked(state: &AppState, bus_index: usize, linked: bool) -> Result<(), String> {
    {
        let mut linking = state
            .linking
            .lock()
            .map_err(|_| "linking lock poisoned".to_string())?;
        linking.set_bus_linked(bus_index, linked)?;
    }

    if linked {
        sync_bus_pair_from_source(state, bus_index)?;
    }

    Ok(())
}

pub fn linked_channel_partner(state: &AppState, channel_index: usize) -> Option<usize> {
    state
        .linking
        .lock()
        .ok()
        .and_then(|linking| linking.channel_partner(channel_index))
}

pub fn linked_bus_partner(state: &AppState, bus_index: usize) -> Option<usize> {
    state
        .linking
        .lock()
        .ok()
        .and_then(|linking| linking.bus_partner(bus_index))
}

fn sync_channel_pair_from_source(state: &AppState, source_index: usize) -> Result<(), String> {
    let Some(partner_index) = linked_channel_partner(state, source_index) else {
        return Ok(());
    };

    let source = state
        .engine
        .parameters
        .channel(source_index)
        .ok_or_else(|| format!("channel index out of range: {source_index}"))?;
    let partner = state
        .engine
        .parameters
        .channel(partner_index)
        .ok_or_else(|| format!("channel index out of range: {partner_index}"))?;

    partner.set_gain_linear(source.gain_linear());
    partner.set_muted(source.muted());
    partner.set_solo(source.solo());

    let source_to_master = {
        let routing = state.engine.routing.read().expect("routing lock poisoned");
        routing
            .channel_routes
            .get(source_index)
            .map(|route| route.to_master)
            .ok_or_else(|| format!("channel route index out of range: {source_index}"))?
    };

    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_route_to_master(partner_index, source_to_master)
}

fn sync_bus_pair_from_source(state: &AppState, source_index: usize) -> Result<(), String> {
    let Some(partner_index) = linked_bus_partner(state, source_index) else {
        return Ok(());
    };

    let source = state
        .engine
        .parameters
        .bus(source_index)
        .ok_or_else(|| format!("bus index out of range: {source_index}"))?;
    let partner = state
        .engine
        .parameters
        .bus(partner_index)
        .ok_or_else(|| format!("bus index out of range: {partner_index}"))?;

    partner.set_gain_linear(source.gain_linear());
    partner.set_muted(source.muted());
    partner.set_solo(source.solo());

    let source_to_master = {
        let routing = state.engine.routing.read().expect("routing lock poisoned");
        routing
            .buses
            .get(source_index)
            .map(|bus| bus.to_master)
            .ok_or_else(|| format!("bus route index out of range: {source_index}"))?
    };

    let mut routing = state.engine.routing.write().expect("routing lock poisoned");
    routing.set_bus_to_master(
        mxyzptlk_audio_engine::BusId(partner_index),
        source_to_master,
    )
}
