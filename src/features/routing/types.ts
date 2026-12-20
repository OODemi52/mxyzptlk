import type { StripColor } from "./strip-colors";
import type { StripIcon } from "./strip-icon-catalog";
import type { SelectionTarget } from "@/features/selection/stores/selection-store";

export type { StripColor, StripIcon };
export type StripTarget = Exclude<SelectionTarget, { kind: "master" }>;
export type StripLabel = { name: string; color: StripColor; icon: StripIcon };

export type BusType = "Mix" | "Aux" | "Group" | "Matrix" | "FxReturn";
export type SendTapPoint = "PreEq" | "PostEq" | "PreFader" | "PostFader";
export type ChannelSource = { kind: "off" } | { kind: "input_channel"; channel_index: number };

export type Bus = StripLabel & {
  id: number;
  bus_type: BusType;
  max_send_gain: number;
  to_master: boolean;
};

export type Send = {
  bus: number;
  level: number;
  tap_point: SendTapPoint;
  enabled: boolean;
};

export type ChannelRoute = StripLabel & {
  sends: Send[];
  to_master: boolean;
};

export type RoutingSnapshot = {
  buses: Bus[];
  channel_routes: ChannelRoute[];
  channel_sources: ChannelSource[];
};

export type LinkingSnapshot = {
  channels: boolean[];
  buses: boolean[];
};
