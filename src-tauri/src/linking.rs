use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, Default)]
pub struct LinkingSnapshot {
    #[serde(default)]
    pub channels: Vec<bool>,
    #[serde(default)]
    pub buses: Vec<bool>,
}

#[derive(Debug)]
pub struct LinkingState {
    channels: Vec<bool>,
    buses: Vec<bool>,
}

impl LinkingState {
    pub fn new(channel_count: usize, bus_count: usize) -> Self {
        Self {
            channels: vec![false; channel_count],
            buses: vec![false; bus_count],
        }
    }

    pub fn snapshot(&self) -> LinkingSnapshot {
        LinkingSnapshot {
            channels: self.channels.clone(),
            buses: self.buses.clone(),
        }
    }

    pub fn apply_snapshot(&mut self, snapshot: &LinkingSnapshot) {
        apply_pairs(&mut self.channels, &snapshot.channels);
        apply_pairs(&mut self.buses, &snapshot.buses);
    }

    pub fn set_channel_linked(&mut self, index: usize, linked: bool) -> Result<(), String> {
        set_pair(&mut self.channels, index, linked)
    }

    pub fn set_bus_linked(&mut self, index: usize, linked: bool) -> Result<(), String> {
        set_pair(&mut self.buses, index, linked)
    }

    pub fn channel_partner(&self, index: usize) -> Option<usize> {
        linked_partner(&self.channels, index)
    }

    pub fn bus_partner(&self, index: usize) -> Option<usize> {
        linked_partner(&self.buses, index)
    }
}

fn apply_pairs(target: &mut [bool], source: &[bool]) {
    target.fill(false);

    let mut pair_start = 0;
    while pair_start + 1 < target.len() {
        let linked = source.get(pair_start).copied().unwrap_or(false)
            || source.get(pair_start + 1).copied().unwrap_or(false);
        target[pair_start] = linked;
        target[pair_start + 1] = linked;
        pair_start += 2;
    }
}

fn set_pair(flags: &mut [bool], index: usize, linked: bool) -> Result<(), String> {
    let (first, second) = pair_bounds(index, flags.len())?;
    flags[first] = linked;
    flags[second] = linked;
    Ok(())
}

fn linked_partner(flags: &[bool], index: usize) -> Option<usize> {
    let (first, second) = pair_bounds(index, flags.len()).ok()?;
    if flags[first] && flags[second] {
        Some(if index == first { second } else { first })
    } else {
        None
    }
}

fn pair_bounds(index: usize, len: usize) -> Result<(usize, usize), String> {
    if index >= len {
        return Err(format!("index out of range: {index}"));
    }

    let first = index - (index % 2);
    let second = first + 1;
    if second >= len {
        return Err(format!(
            "index does not belong to a full adjacent pair: {index}"
        ));
    }

    Ok((first, second))
}
