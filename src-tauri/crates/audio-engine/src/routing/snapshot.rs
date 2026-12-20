use serde::{Deserialize, Serialize};

use super::{Bus, ChannelRoute, ChannelSource};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RoutingSnapshot {
    pub buses: Vec<Bus>,
    pub channel_routes: Vec<ChannelRoute>,
    #[serde(default)]
    pub channel_sources: Vec<ChannelSource>,
}
