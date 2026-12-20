use serde::{Deserialize, Serialize};

pub const MUTE_GROUP_COUNT: usize = 8;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct MuteGroupSnapshot {
    pub name: String,
    pub active: bool,
    pub channels: Vec<bool>,
    pub buses: Vec<bool>,
}

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct MuteGroupsSnapshot {
    #[serde(default)]
    pub groups: Vec<MuteGroupSnapshot>,
}

#[derive(Debug)]
pub struct MuteGroupsState {
    groups: Vec<MuteGroupSnapshot>,
    channel_count: usize,
    bus_count: usize,
}

impl MuteGroupsState {
    pub fn new(channel_count: usize, bus_count: usize) -> Self {
        Self {
            groups: default_groups(channel_count, bus_count),
            channel_count,
            bus_count,
        }
    }

    pub fn snapshot(&self) -> MuteGroupsSnapshot {
        MuteGroupsSnapshot {
            groups: self.groups.clone(),
        }
    }

    pub fn apply_snapshot(&mut self, snapshot: &MuteGroupsSnapshot) {
        self.groups = default_groups(self.channel_count, self.bus_count);

        for (index, group) in snapshot.groups.iter().enumerate().take(MUTE_GROUP_COUNT) {
            let target = &mut self.groups[index];
            target.name = group.name.clone();
            target.active = group.active;
            apply_members(&mut target.channels, &group.channels);
            apply_members(&mut target.buses, &group.buses);
        }
    }

    pub fn set_name(&mut self, group_index: usize, name: String) -> Result<(), String> {
        let group = self
            .groups
            .get_mut(group_index)
            .ok_or_else(|| format!("mute group index out of range: {group_index}"))?;
        group.name = name;
        Ok(())
    }

    pub fn set_active(&mut self, group_index: usize, active: bool) -> Result<(), String> {
        let group = self
            .groups
            .get_mut(group_index)
            .ok_or_else(|| format!("mute group index out of range: {group_index}"))?;
        group.active = active;
        Ok(())
    }

    pub fn set_channel_member(
        &mut self,
        group_index: usize,
        channel_index: usize,
        member: bool,
    ) -> Result<(), String> {
        let group = self
            .groups
            .get_mut(group_index)
            .ok_or_else(|| format!("mute group index out of range: {group_index}"))?;
        let channel = group
            .channels
            .get_mut(channel_index)
            .ok_or_else(|| format!("channel index out of range: {channel_index}"))?;
        *channel = member;
        Ok(())
    }

    pub fn set_bus_member(
        &mut self,
        group_index: usize,
        bus_index: usize,
        member: bool,
    ) -> Result<(), String> {
        let group = self
            .groups
            .get_mut(group_index)
            .ok_or_else(|| format!("mute group index out of range: {group_index}"))?;
        let bus = group
            .buses
            .get_mut(bus_index)
            .ok_or_else(|| format!("bus index out of range: {bus_index}"))?;
        *bus = member;
        Ok(())
    }

    pub fn effective_channel_mutes(&self) -> Vec<bool> {
        let mut effective = vec![false; self.channel_count];
        for group in self.groups.iter().filter(|group| group.active) {
            for (index, member) in group.channels.iter().enumerate() {
                if *member {
                    effective[index] = true;
                }
            }
        }
        effective
    }

    pub fn effective_bus_mutes(&self) -> Vec<bool> {
        let mut effective = vec![false; self.bus_count];
        for group in self.groups.iter().filter(|group| group.active) {
            for (index, member) in group.buses.iter().enumerate() {
                if *member {
                    effective[index] = true;
                }
            }
        }
        effective
    }
}

fn default_groups(channel_count: usize, bus_count: usize) -> Vec<MuteGroupSnapshot> {
    (0..MUTE_GROUP_COUNT)
        .map(|index| MuteGroupSnapshot {
            name: format!("Mute {}", index + 1),
            active: false,
            channels: vec![false; channel_count],
            buses: vec![false; bus_count],
        })
        .collect()
}

fn apply_members(target: &mut [bool], source: &[bool]) {
    target.fill(false);
    for (index, member) in source.iter().enumerate().take(target.len()) {
        target[index] = *member;
    }
}
