// A session or recording saved with new artwork must still load in 0.1.0.
// Leave its original color/icon fields readable, and put the full choices in
// an optional field that older mixers ignore. IPC uses the exact enums.
use std::borrow::Cow;

use mxyzptlk_audio_engine::{RoutingSnapshot, StripColor, StripIcon};
use serde::{Deserialize, Deserializer, Serialize, Serializer};

#[derive(Serialize, Deserialize)]
struct StoredRouting {
    #[serde(flatten)]
    routing: RoutingSnapshot,
    #[serde(default)]
    strip_labels: Vec<Label>,
}

#[derive(Copy, Clone, Serialize, Deserialize)]
enum Target {
    Channel(usize),
    Bus(usize),
}

#[derive(Serialize, Deserialize)]
struct Label {
    target: Target,
    color: StripColor,
    icon: StripIcon,
}

impl Label {
    fn classic(&self) -> Self {
        let color = match self.color {
            StripColor::Coral | StripColor::Rose => StripColor::Red,
            StripColor::Orange | StripColor::Copper | StripColor::Lemon | StripColor::Sand => {
                StripColor::Yellow
            }
            StripColor::Lime | StripColor::Mint | StripColor::Sage => StripColor::Green,
            StripColor::Teal | StripColor::Sky => StripColor::Cyan,
            StripColor::Indigo => StripColor::Blue,
            StripColor::Lilac | StripColor::Pink | StripColor::Magenta => StripColor::Purple,
            StripColor::Silver => StripColor::Slate,
            other => other,
        };
        use StripIcon::*;
        let icon = match self.icon {
            None | Microphone | MusicNote | Guitar | PianoKeys | Headphones | Speaker | Radio
            | VideoCamera | Waveform => self.icon,
            Handheld | Wireless | Lapel | Lead | Backing | Choir | Speech | Lectern | Reading
            | Prayer | Audience | Talkback => Microphone,
            Acoustic | Bass | Amp => Guitar,
            Grand | Organ | Synth => PianoKeys,
            Computer | Laptop | Phone | Tablet | Slides => VideoCamera,
            Headset | InEar => Headphones,
            Wedge | Pa | Sub | Church | Zone => Speaker,
            Bluetooth | Broadcast => Radio,
            Recording | Usb | Console | Effect | Reverb | Delay | Chorus | Equalizer | Aux
            | Stereo | Group | Oscillator => Waveform,
            Spare => None,
            _ => MusicNote,
        };
        Self {
            target: self.target,
            color,
            icon,
        }
    }

    fn apply(&self, routing: &mut RoutingSnapshot) -> bool {
        match self.target {
            Target::Channel(index) => routing.channel_routes.get_mut(index).map(|channel| {
                channel.color = self.color;
                channel.icon = self.icon;
            }),
            Target::Bus(index) => routing.buses.get_mut(index).map(|bus| {
                bus.color = self.color;
                bus.icon = self.icon;
            }),
        }
        .is_some()
    }
}

pub(super) fn serialize<S: Serializer>(
    routing: &RoutingSnapshot,
    serializer: S,
) -> Result<S::Ok, S::Error> {
    let channels = routing
        .channel_routes
        .iter()
        .enumerate()
        .map(|(index, channel)| Label {
            target: Target::Channel(index),
            color: channel.color,
            icon: channel.icon,
        });
    let buses = routing.buses.iter().enumerate().map(|(index, bus)| Label {
        target: Target::Bus(index),
        color: bus.color,
        icon: bus.icon,
    });
    let mut original = Cow::Borrowed(routing);
    let mut strip_labels = Vec::new();
    for label in channels.chain(buses) {
        let fallback = label.classic();
        if label.color != fallback.color || label.icon != fallback.icon {
            fallback.apply(original.to_mut());
            strip_labels.push(label);
        }
    }
    if strip_labels.is_empty() {
        return routing.serialize(serializer);
    }
    StoredRouting {
        routing: original.into_owned(),
        strip_labels,
    }
    .serialize(serializer)
}

pub(super) fn deserialize<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<RoutingSnapshot, D::Error> {
    let mut stored = StoredRouting::deserialize(deserializer)?;
    for label in stored.strip_labels {
        if !label.apply(&mut stored.routing) {
            return Err(serde::de::Error::custom("strip label target out of range"));
        }
    }
    Ok(stored.routing)
}

#[cfg(test)]
mod tests {
    use super::*;
    use mxyzptlk_audio_engine::RoutingPlan;

    #[derive(Serialize, Deserialize)]
    struct Profile(#[serde(with = "super")] RoutingSnapshot);

    #[test]
    fn classic_routing_is_unchanged_and_legacy_profiles_without_artwork_still_load() {
        let routing = RoutingPlan::new(2, 1).snapshot();
        let mut classic = serde_json::to_value(&routing).unwrap();
        assert_eq!(classic, serde_json::to_value(Profile(routing)).unwrap());
        let channel = classic["channel_routes"][0].as_object_mut().unwrap();
        channel.remove("color");
        channel.remove("icon");
        let Profile(read) = serde_json::from_value(classic).unwrap();
        assert_eq!(read.channel_routes[0].color, StripColor::Blue);
        assert_eq!(read.channel_routes[0].icon, StripIcon::None);
    }

    #[test]
    fn expanded_labels_survive_save_with_classic_fallbacks_and_full_ipc_labels() {
        let mut routing = RoutingPlan::new(2, 1).snapshot();
        routing.channel_routes[1].name = "Pastor HH".into();
        routing.channel_routes[1].color = StripColor::Mint;
        routing.channel_routes[1].icon = StripIcon::Lapel;
        routing.buses[0].name = "iEM".into();
        routing.buses[0].icon = StripIcon::InEar;
        let expected = serde_json::to_value(&routing).unwrap();
        assert_eq!(expected["channel_routes"][1]["color"], "Mint");
        assert_eq!(expected["channel_routes"][1]["icon"], "Lapel");
        assert_eq!(expected["buses"][0]["icon"], "InEar");
        let saved = serde_json::to_value(Profile(routing)).unwrap();
        assert_eq!(saved["strip_labels"].as_array().unwrap().len(), 2);
        let classic: RoutingSnapshot = serde_json::from_value(saved.clone()).unwrap();
        assert_eq!(classic.channel_routes[1].name, "Pastor HH");
        assert_eq!(classic.channel_routes[1].color, StripColor::Green);
        assert_eq!(classic.channel_routes[1].icon, StripIcon::Microphone);
        assert_eq!(classic.buses[0].icon, StripIcon::Headphones);
        let Profile(read) = serde_json::from_value(saved).unwrap();
        assert_eq!(expected, serde_json::to_value(read).unwrap());
    }

    #[test]
    fn invalid_label_targets_are_rejected() {
        let mut document = serde_json::to_value(RoutingPlan::new(2, 1).snapshot()).unwrap();
        document["strip_labels"] = serde_json::json!([
            {"target": {"Channel":2}, "color":"Pink", "icon":"Overhead"}
        ]);
        assert!(serde_json::from_value::<Profile>(document).is_err());
    }
}
