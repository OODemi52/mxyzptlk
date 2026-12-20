use std::ops::{Deref, DerefMut};
use std::sync::atomic::{fence, AtomicBool, AtomicU32, AtomicU64, AtomicU8, AtomicUsize, Ordering};
use std::sync::{LockResult, PoisonError, RwLock, RwLockReadGuard, RwLockWriteGuard};

use serde::{Deserialize, Deserializer, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct BusId(pub usize);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum BusType {
    Mix,
    Aux,
    Group,
    Matrix,
    FxReturn,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SendTapPoint {
    PreEq,
    PostEq,
    PreFader,
    PostFader,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum StripColor {
    Slate,
    Red,
    Green,
    Yellow,
    Blue,
    Purple,
    Cyan,
    White,
    Coral,
    Orange,
    Lemon,
    Lime,
    Mint,
    Teal,
    Sky,
    Indigo,
    Lilac,
    Magenta,
    Pink,
    Rose,
    Copper,
    Sand,
    Sage,
    Silver,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum StripIcon {
    None,
    Microphone,
    MusicNote,
    Guitar,
    PianoKeys,
    Headphones,
    Speaker,
    Radio,
    VideoCamera,
    Waveform,
    Handheld,
    Wireless,
    Lapel,
    Headset,
    Lead,
    Backing,
    Choir,
    Speech,
    Lectern,
    Reading,
    Prayer,
    Acoustic,
    Bass,
    Grand,
    Organ,
    Synth,
    Strings,
    Trumpet,
    Sax,
    Amp,
    DrumKit,
    Kick,
    Snare,
    RackTom,
    FloorTom,
    HiHat,
    Cymbal,
    Overhead,
    Shaker,
    Conga,
    Claps,
    Click,
    Computer,
    Laptop,
    Phone,
    Tablet,
    Slides,
    Tracks,
    Playback,
    Disc,
    Bluetooth,
    Usb,
    InEar,
    Wedge,
    Pa,
    Sub,
    Audience,
    Talkback,
    Recording,
    Broadcast,
    Church,
    Zone,
    Console,
    Effect,
    Reverb,
    Delay,
    Chorus,
    Equalizer,
    Aux,
    Stereo,
    Group,
    Spare,
    Oscillator,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum ChannelSource {
    Off,
    InputChannel { channel_index: usize },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Bus {
    pub id: BusId,
    pub name: String,
    #[serde(default = "default_bus_strip_color")]
    pub color: StripColor,
    #[serde(default = "default_strip_icon")]
    pub icon: StripIcon,
    pub bus_type: BusType,
    pub max_send_gain: f32,
    pub to_master: bool,
}

impl Bus {
    pub fn new(id: BusId, name: String, bus_type: BusType, max_send_gain: f32) -> Self {
        Self {
            id,
            name,
            color: StripColor::Cyan,
            icon: StripIcon::Speaker,
            bus_type,
            max_send_gain,
            to_master: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChannelRoute {
    #[serde(default)]
    pub name: String,
    #[serde(default = "default_channel_strip_color")]
    pub color: StripColor,
    #[serde(default = "default_strip_icon")]
    pub icon: StripIcon,
    pub sends: Vec<Send>,
    pub to_master: bool,
}

#[derive(Debug, Clone)]
pub struct RoutingPlan {
    pub channel_routes: Vec<ChannelRoute>,
    pub channel_sources: Vec<ChannelSource>,
    pub buses: Vec<Bus>,
}

/// Shared routing metadata with a fixed-size, lock-free mirror for the audio thread.
///
/// A write guard publishes the complete DSP-relevant portion of the plan when it
/// is dropped. The engine reads that mirror through a revision check, so it
/// either adopts one complete revision or retains the previous block's routes.
pub struct RoutingState {
    metadata: RwLock<RoutingPlan>,
    realtime: RealtimeRouting,
}

pub struct RoutingWriteGuard<'a> {
    metadata: RwLockWriteGuard<'a, RoutingPlan>,
    realtime: &'a RealtimeRouting,
}

struct RealtimeRouting {
    revision: AtomicU64,
    channel_sources: Vec<AtomicUsize>,
    channel_to_master: Vec<AtomicBool>,
    sends: Vec<RealtimeSend>,
    bus_to_master: Vec<AtomicBool>,
    bus_count: usize,
}

struct RealtimeSend {
    bus: AtomicUsize,
    enabled: AtomicBool,
    level_bits: AtomicU32,
    tap_point: AtomicU8,
}

#[derive(Debug, Clone, Copy, Serialize)]
pub struct Send {
    pub bus: BusId,
    pub level: f32,
    pub tap_point: SendTapPoint,
    pub enabled: bool,
}

impl<'de> Deserialize<'de> for Send {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        #[derive(Deserialize)]
        struct LegacySend {
            bus: BusId,
            level: f32,
            enabled: bool,
            #[serde(default)]
            tap_point: Option<SendTapPoint>,
            #[serde(default)]
            pre_fader: Option<bool>,
        }

        let legacy = LegacySend::deserialize(deserializer)?;
        let tap_point = legacy.tap_point.unwrap_or_else(|| {
            if legacy.pre_fader.unwrap_or(false) {
                SendTapPoint::PreFader
            } else {
                SendTapPoint::PostFader
            }
        });

        Ok(Self {
            bus: legacy.bus,
            level: legacy.level,
            tap_point,
            enabled: legacy.enabled,
        })
    }
}

impl RoutingPlan {
    pub fn new(channel_count: usize, bus_count: usize) -> Self {
        let max_send_gain = 1.0;
        let buses = (0..bus_count)
            .map(|idx| {
                Bus::new(
                    BusId(idx),
                    format!("Bus {}", idx + 1),
                    BusType::Mix,
                    max_send_gain,
                )
            })
            .collect::<Vec<_>>();

        let channel_routes = (0..channel_count)
            .map(|idx| ChannelRoute {
                name: format!("Channel {}", idx + 1),
                color: StripColor::Blue,
                icon: StripIcon::Microphone,
                sends: buses.iter().map(|bus| Send::new(bus.id)).collect(),
                to_master: true,
            })
            .collect();
        let channel_sources = (0..channel_count)
            .map(ChannelSource::default_for_channel)
            .collect();

        Self {
            channel_routes,
            channel_sources,
            buses,
        }
    }

    pub fn bus_count(&self) -> usize {
        self.buses.len()
    }

    pub fn snapshot(&self) -> super::snapshot::RoutingSnapshot {
        super::snapshot::RoutingSnapshot {
            buses: self.buses.clone(),
            channel_routes: self.channel_routes.clone(),
            channel_sources: self.channel_sources.clone(),
        }
    }

    pub fn set_channel_source(
        &mut self,
        channel_index: usize,
        source: ChannelSource,
    ) -> Result<(), String> {
        let target = self
            .channel_sources
            .get_mut(channel_index)
            .ok_or_else(|| format!("channel index out of range: {}", channel_index))?;
        *target = source;
        Ok(())
    }

    pub fn set_channel_name(
        &mut self,
        channel_index: usize,
        name: impl Into<String>,
    ) -> Result<(), String> {
        let route = self
            .channel_routes
            .get_mut(channel_index)
            .ok_or_else(|| format!("channel index out of range: {}", channel_index))?;
        route.name = name.into();
        Ok(())
    }

    pub fn set_channel_color(
        &mut self,
        channel_index: usize,
        color: StripColor,
    ) -> Result<(), String> {
        let route = self
            .channel_routes
            .get_mut(channel_index)
            .ok_or_else(|| format!("channel index out of range: {}", channel_index))?;
        route.color = color;
        Ok(())
    }

    pub fn set_channel_icon(
        &mut self,
        channel_index: usize,
        icon: StripIcon,
    ) -> Result<(), String> {
        let route = self
            .channel_routes
            .get_mut(channel_index)
            .ok_or_else(|| format!("channel index out of range: {}", channel_index))?;
        route.icon = icon;
        Ok(())
    }

    pub fn set_bus_name(&mut self, bus: BusId, name: impl Into<String>) -> Result<(), String> {
        let bus_entry = self
            .buses
            .get_mut(bus.0)
            .ok_or_else(|| format!("bus index out of range: {}", bus.0))?;
        bus_entry.name = name.into();
        Ok(())
    }

    pub fn set_bus_color(&mut self, bus: BusId, color: StripColor) -> Result<(), String> {
        let bus_entry = self
            .buses
            .get_mut(bus.0)
            .ok_or_else(|| format!("bus index out of range: {}", bus.0))?;
        bus_entry.color = color;
        Ok(())
    }

    pub fn set_bus_icon(&mut self, bus: BusId, icon: StripIcon) -> Result<(), String> {
        let bus_entry = self
            .buses
            .get_mut(bus.0)
            .ok_or_else(|| format!("bus index out of range: {}", bus.0))?;
        bus_entry.icon = icon;
        Ok(())
    }

    pub fn set_bus_type(&mut self, bus: BusId, bus_type: BusType) -> Result<(), String> {
        let bus_entry = self
            .buses
            .get_mut(bus.0)
            .ok_or_else(|| format!("bus index out of range: {}", bus.0))?;
        bus_entry.bus_type = bus_type;
        Ok(())
    }

    pub fn set_bus_to_master(&mut self, bus: BusId, to_master: bool) -> Result<(), String> {
        let bus_entry = self
            .buses
            .get_mut(bus.0)
            .ok_or_else(|| format!("bus index out of range: {}", bus.0))?;
        bus_entry.to_master = to_master;
        Ok(())
    }

    pub fn set_route_to_master(
        &mut self,
        channel_index: usize,
        to_master: bool,
    ) -> Result<(), String> {
        let route = self
            .channel_routes
            .get_mut(channel_index)
            .ok_or_else(|| format!("channel index out of range: {}", channel_index))?;
        route.to_master = to_master;
        Ok(())
    }

    pub fn set_send_enabled(
        &mut self,
        channel_index: usize,
        bus: BusId,
        enabled: bool,
    ) -> Result<(), String> {
        let max_gain = self
            .buses
            .get(bus.0)
            .ok_or_else(|| format!("bus index out of range: {}", bus.0))?
            .max_send_gain;
        let send = self.send_mut(channel_index, bus)?;
        if enabled && !send.enabled && send.level <= 0.0 {
            send.set_level(max_gain, max_gain);
        }
        send.enabled = enabled;
        Ok(())
    }

    pub fn set_send_tap_point(
        &mut self,
        channel_index: usize,
        bus: BusId,
        tap_point: SendTapPoint,
    ) -> Result<(), String> {
        let send = self.send_mut(channel_index, bus)?;
        send.tap_point = tap_point;
        Ok(())
    }

    pub fn set_send_level(
        &mut self,
        channel_index: usize,
        bus: BusId,
        level: f32,
    ) -> Result<(), String> {
        let max_gain = self
            .buses
            .get(bus.0)
            .ok_or_else(|| format!("bus index out of range: {}", bus.0))?
            .max_send_gain;
        let send = self.send_mut(channel_index, bus)?;
        send.set_level(level, max_gain);
        Ok(())
    }

    fn send_mut(&mut self, channel_index: usize, bus: BusId) -> Result<&mut Send, String> {
        let route = self
            .channel_routes
            .get_mut(channel_index)
            .ok_or_else(|| format!("channel index out of range: {}", channel_index))?;
        route
            .sends
            .get_mut(bus.0)
            .ok_or_else(|| format!("bus index out of range: {}", bus.0))
    }
}

impl RoutingState {
    pub fn new(plan: RoutingPlan) -> Self {
        let realtime = RealtimeRouting::new(&plan);
        Self {
            metadata: RwLock::new(plan),
            realtime,
        }
    }

    pub fn read(&self) -> LockResult<RwLockReadGuard<'_, RoutingPlan>> {
        self.metadata.read()
    }

    pub fn write(&self) -> LockResult<RoutingWriteGuard<'_>> {
        match self.metadata.write() {
            Ok(metadata) => Ok(RoutingWriteGuard {
                metadata,
                realtime: &self.realtime,
            }),
            Err(error) => Err(PoisonError::new(RoutingWriteGuard {
                metadata: error.into_inner(),
                realtime: &self.realtime,
            })),
        }
    }

    /// Refresh `target` without waiting for the metadata lock.
    ///
    /// Returns the newly copied revision. If no new complete revision is
    /// available, the caller keeps using its previous routing plan.
    pub(crate) fn refresh_realtime(
        &self,
        target: &mut RoutingPlan,
        applied_revision: u64,
    ) -> Option<u64> {
        self.realtime.read_into(target, applied_revision)
    }
}

impl Deref for RoutingWriteGuard<'_> {
    type Target = RoutingPlan;

    fn deref(&self) -> &Self::Target {
        &self.metadata
    }
}

impl DerefMut for RoutingWriteGuard<'_> {
    fn deref_mut(&mut self) -> &mut Self::Target {
        &mut self.metadata
    }
}

impl Drop for RoutingWriteGuard<'_> {
    fn drop(&mut self) {
        self.realtime.publish(&self.metadata);
    }
}

impl RealtimeRouting {
    fn new(plan: &RoutingPlan) -> Self {
        let channel_count = plan.channel_routes.len();
        let bus_count = plan.buses.len();
        let state = Self {
            revision: AtomicU64::new(0),
            channel_sources: (0..channel_count)
                .map(|_| AtomicUsize::new(SOURCE_OFF))
                .collect(),
            channel_to_master: (0..channel_count).map(|_| AtomicBool::new(false)).collect(),
            sends: (0..channel_count.saturating_mul(bus_count))
                .map(|_| RealtimeSend {
                    bus: AtomicUsize::new(0),
                    enabled: AtomicBool::new(false),
                    level_bits: AtomicU32::new(0.0_f32.to_bits()),
                    tap_point: AtomicU8::new(encode_tap_point(SendTapPoint::PostFader)),
                })
                .collect(),
            bus_to_master: (0..bus_count).map(|_| AtomicBool::new(false)).collect(),
            bus_count,
        };
        state.publish(plan);
        state
    }

    fn publish(&self, plan: &RoutingPlan) {
        // The metadata write lock serializes publishers. An odd revision tells
        // the callback to retain its prior plan instead of observing a partial
        // multi-field update.
        self.revision.fetch_add(1, Ordering::SeqCst);

        for (channel_index, source) in self.channel_sources.iter().enumerate() {
            let value = plan
                .channel_sources
                .get(channel_index)
                .copied()
                .unwrap_or_else(|| ChannelSource::default_for_channel(channel_index));
            source.store(encode_source(value), Ordering::Relaxed);
        }

        for (channel_index, to_master) in self.channel_to_master.iter().enumerate() {
            let route = plan.channel_routes.get(channel_index);
            to_master.store(
                route.map(|route| route.to_master).unwrap_or(false),
                Ordering::Relaxed,
            );

            for bus_index in 0..self.bus_count {
                let send_index = channel_index * self.bus_count + bus_index;
                let target = &self.sends[send_index];
                let send = route.and_then(|route| route.sends.get(bus_index));
                target.bus.store(
                    send.map(|send| send.bus.0).unwrap_or(bus_index),
                    Ordering::Relaxed,
                );
                target.enabled.store(
                    send.map(|send| send.enabled).unwrap_or(false),
                    Ordering::Relaxed,
                );
                target.level_bits.store(
                    send.map(|send| send.level).unwrap_or(0.0).to_bits(),
                    Ordering::Relaxed,
                );
                target.tap_point.store(
                    encode_tap_point(
                        send.map(|send| send.tap_point)
                            .unwrap_or(SendTapPoint::PostFader),
                    ),
                    Ordering::Relaxed,
                );
            }
        }

        for (bus_index, to_master) in self.bus_to_master.iter().enumerate() {
            to_master.store(
                plan.buses
                    .get(bus_index)
                    .map(|bus| bus.to_master)
                    .unwrap_or(false),
                Ordering::Relaxed,
            );
        }

        self.revision.fetch_add(1, Ordering::SeqCst);
    }

    fn read_into(&self, target: &mut RoutingPlan, applied_revision: u64) -> Option<u64> {
        let revision = self.revision.load(Ordering::SeqCst);
        if revision & 1 != 0 || revision == applied_revision {
            return None;
        }

        for (channel_index, target_source) in target.channel_sources.iter_mut().enumerate() {
            let encoded = self
                .channel_sources
                .get(channel_index)
                .map(|source| source.load(Ordering::Relaxed))
                .unwrap_or(SOURCE_OFF);
            *target_source = decode_source(encoded);
        }

        for (channel_index, target_route) in target.channel_routes.iter_mut().enumerate() {
            target_route.to_master = self
                .channel_to_master
                .get(channel_index)
                .map(|route| route.load(Ordering::Relaxed))
                .unwrap_or(false);

            for (bus_index, target_send) in target_route.sends.iter_mut().enumerate() {
                let Some(source_send) = self
                    .sends
                    .get(channel_index.saturating_mul(self.bus_count) + bus_index)
                else {
                    target_send.bus = BusId(bus_index);
                    target_send.enabled = false;
                    target_send.level = 0.0;
                    target_send.tap_point = SendTapPoint::PostFader;
                    continue;
                };
                target_send.bus = BusId(source_send.bus.load(Ordering::Relaxed));
                target_send.enabled = source_send.enabled.load(Ordering::Relaxed);
                target_send.level = f32::from_bits(source_send.level_bits.load(Ordering::Relaxed));
                target_send.tap_point =
                    decode_tap_point(source_send.tap_point.load(Ordering::Relaxed));
            }
        }

        for (bus_index, target_bus) in target.buses.iter_mut().enumerate() {
            target_bus.to_master = self
                .bus_to_master
                .get(bus_index)
                .map(|route| route.load(Ordering::Relaxed))
                .unwrap_or(false);
        }

        // The full fence prevents the field loads above from moving past the
        // final revision check. A changed revision rejects the scratch copy.
        fence(Ordering::SeqCst);
        (self.revision.load(Ordering::SeqCst) == revision).then_some(revision)
    }
}

const SOURCE_OFF: usize = usize::MAX;

fn encode_source(source: ChannelSource) -> usize {
    match source {
        ChannelSource::Off => SOURCE_OFF,
        ChannelSource::InputChannel { channel_index } => channel_index,
    }
}

fn decode_source(source: usize) -> ChannelSource {
    if source == SOURCE_OFF {
        ChannelSource::Off
    } else {
        ChannelSource::InputChannel {
            channel_index: source,
        }
    }
}

const fn encode_tap_point(tap_point: SendTapPoint) -> u8 {
    match tap_point {
        SendTapPoint::PreEq => 0,
        SendTapPoint::PostEq => 1,
        SendTapPoint::PreFader => 2,
        SendTapPoint::PostFader => 3,
    }
}

const fn decode_tap_point(tap_point: u8) -> SendTapPoint {
    match tap_point {
        0 => SendTapPoint::PreEq,
        1 => SendTapPoint::PostEq,
        2 => SendTapPoint::PreFader,
        _ => SendTapPoint::PostFader,
    }
}

impl Send {
    pub fn new(bus: BusId) -> Self {
        Self {
            bus,
            level: 0.0,
            tap_point: SendTapPoint::PostFader,
            enabled: false,
        }
    }

    pub fn set_level(&mut self, level: f32, max_gain: f32) {
        self.level = level.clamp(0.0, max_gain);
    }
}

fn default_channel_strip_color() -> StripColor {
    StripColor::Blue
}

fn default_bus_strip_color() -> StripColor {
    StripColor::Cyan
}

fn default_strip_icon() -> StripIcon {
    StripIcon::None
}

impl ChannelSource {
    pub fn default_for_channel(channel_index: usize) -> Self {
        Self::InputChannel { channel_index }
    }
}

#[cfg(test)]
mod tests {
    use super::{BusId, ChannelSource, RoutingPlan, RoutingState, SendTapPoint};

    #[test]
    fn write_guard_publishes_every_dsp_routing_field() {
        let state = RoutingState::new(RoutingPlan::new(2, 2));
        let mut target = RoutingPlan::new(2, 2);
        let initial_revision = state
            .refresh_realtime(&mut target, 0)
            .expect("initial routing revision");

        {
            let mut plan = state.write().expect("routing write lock");
            plan.set_channel_source(0, ChannelSource::Off).unwrap();
            plan.set_route_to_master(0, false).unwrap();
            plan.set_send_enabled(0, BusId(0), true).unwrap();
            plan.set_send_level(0, BusId(0), 0.37).unwrap();
            plan.set_send_tap_point(0, BusId(0), SendTapPoint::PreEq)
                .unwrap();
            plan.channel_routes[0].sends[0].bus = BusId(1);
            plan.set_bus_to_master(BusId(0), false).unwrap();
        }

        let revision = state
            .refresh_realtime(&mut target, initial_revision)
            .expect("updated routing revision");
        assert!(revision > initial_revision);
        assert_eq!(target.channel_sources[0], ChannelSource::Off);
        assert!(!target.channel_routes[0].to_master);
        assert_eq!(target.channel_routes[0].sends[0].bus, BusId(1));
        assert!(target.channel_routes[0].sends[0].enabled);
        assert_eq!(target.channel_routes[0].sends[0].level, 0.37);
        assert_eq!(
            target.channel_routes[0].sends[0].tap_point,
            SendTapPoint::PreEq
        );
        assert!(!target.buses[0].to_master);
        assert!(state.refresh_realtime(&mut target, revision).is_none());
    }
}
