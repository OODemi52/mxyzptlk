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

pub fn apply_input_patch(
    state: &AppState,
    expected_sources: &[ChannelSource],
    sources: &[ChannelSource],
) -> Result<(), String> {
    // Dropping one guard publishes one complete routing revision. Never
    // publish an intermediate mix when the operator patches a whole bank.
    let mut routing = state
        .engine
        .routing
        .write()
        .map_err(|_| "Routing unavailable.")?;
    replace_sources(&mut routing.channel_sources, expected_sources, sources)
}

fn replace_sources(
    current: &mut [ChannelSource],
    expected: &[ChannelSource],
    proposed: &[ChannelSource],
) -> Result<(), String> {
    if current != expected {
        return Err(
            "The live input patch changed. Review the current sources and try again.".into(),
        );
    }
    if proposed.len() != current.len()
        || proposed.iter().zip(current.iter()).any(|(next, prior)| {
            next != prior && matches!(next, ChannelSource::InputChannel { channel_index } if *channel_index >= current.len())
        })
    {
        return Err("Input patch does not match this mixer's channel layout.".into());
    }
    // Sources may be duplicated or offline. Linked strips have independent inputs.
    current.copy_from_slice(proposed);
    Ok(())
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

#[derive(serde::Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum StripTarget {
    Channel { index: usize },
    Bus { index: usize },
}

#[derive(serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StripLabelChanges {
    name: Option<String>,
    color: Option<StripColor>,
    icon: Option<StripIcon>,
}

pub fn set_strip_label(
    state: &AppState,
    target: StripTarget,
    changes: StripLabelChanges,
) -> Result<(), String> {
    let mut routing = state
        .engine
        .routing
        .write()
        .map_err(|_| "Routing unavailable.")?;
    apply_strip_label(&mut routing, target, changes)
}

fn apply_strip_label(
    routing: &mut mxyzptlk_audio_engine::RoutingPlan,
    target: StripTarget,
    changes: StripLabelChanges,
) -> Result<(), String> {
    // Even on linked strips, identity belongs only to the clicked channel or bus.
    let (name, color, icon) = match target {
        StripTarget::Channel { index } => {
            let channel = routing
                .channel_routes
                .get_mut(index)
                .ok_or("Channel unavailable.")?;
            (&mut channel.name, &mut channel.color, &mut channel.icon)
        }
        StripTarget::Bus { index } => {
            let bus = routing.buses.get_mut(index).ok_or("Bus unavailable.")?;
            (&mut bus.name, &mut bus.color, &mut bus.icon)
        }
    };
    if let Some(value) = changes.name {
        let value = value.trim();
        if value.is_empty() || value.chars().count() > 24 || value.chars().any(char::is_control) {
            return Err("Use 1 to 24 printable characters for the strip name.".into());
        }
        *name = value.to_owned();
    }
    if let Some(value) = changes.color {
        *color = value;
    }
    if let Some(value) = changes.icon {
        *icon = value;
    }
    Ok(())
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

#[cfg(test)]
mod tests {
    use super::{replace_sources, ChannelSource};

    #[test]
    fn strip_label_edits_are_atomic_and_scoped_to_the_target() {
        use super::{apply_strip_label, StripTarget};
        use mxyzptlk_audio_engine::{RoutingPlan, StripColor, StripIcon};
        use serde_json::{from_value, json, to_value};

        let mut plan = RoutingPlan::new(2, 1);
        let before = to_value(plan.snapshot()).unwrap();
        let update = json!({ "name": "  Pastor HH  ", "color": "Lime", "icon": "Wireless" });
        let channel = || StripTarget::Channel { index: 1 };
        let invalid = json!({ "name":"first\nsecond", "color":"Mint", "icon":"Amp" });
        assert!(apply_strip_label(&mut plan, channel(), from_value(invalid).unwrap()).is_err());
        let missing = StripTarget::Bus { index: 1 };
        assert!(
            apply_strip_label(&mut plan, missing, from_value(update.clone()).unwrap()).is_err()
        );
        assert_eq!(before, to_value(plan.snapshot()).unwrap());

        apply_strip_label(&mut plan, channel(), from_value(update).unwrap()).unwrap();
        let bus = from_value(json!({ "kind": "bus", "index": 0 })).unwrap();
        let edit = from_value(json!({ "icon": "None" })).unwrap();
        apply_strip_label(&mut plan, bus, edit).unwrap();
        assert_eq!(plan.channel_routes[1].name, "Pastor HH");
        assert_eq!(plan.channel_routes[1].color, StripColor::Lime);
        assert_eq!(plan.channel_routes[1].icon, StripIcon::Wireless);
        assert_eq!(plan.buses[0].name, "Bus 1");
        assert_eq!(plan.buses[0].color, StripColor::Cyan);
        assert_eq!(plan.buses[0].icon, StripIcon::None);
        let after = to_value(plan.snapshot()).unwrap();
        assert_eq!(after["channel_routes"][0], before["channel_routes"][0]);
        assert_eq!(
            after["channel_routes"][1]["sends"],
            before["channel_routes"][1]["sends"]
        );
        assert_eq!(after["channel_sources"], before["channel_sources"]);
    }

    fn input(channel_index: usize) -> ChannelSource {
        ChannelSource::InputChannel { channel_index }
    }

    #[test]
    fn input_patch_checks_every_source_before_replacing_any() {
        let initial = [input(0), input(1), input(2)];
        let mut current = initial;
        let edited = [input(1), input(1), ChannelSource::Off];
        assert!(replace_sources(&mut current, &initial, &[input(1)]).is_err());
        assert!(replace_sources(&mut current, &initial, &[input(1), input(2), input(3)]).is_err());
        assert_eq!(current, initial);
        replace_sources(&mut current, &initial, &edited).unwrap();
        assert_eq!(current, edited);
        assert!(replace_sources(&mut current, &initial, &initial).is_err());
        assert_eq!(current, edited);
    }
}
