export type BusType = "Mix" | "Aux" | "Group" | "Matrix" | "FxReturn";
export type SendTapPoint = "PreEq" | "PostEq" | "PreFader" | "PostFader";
export type StripColor =
  | "Slate"
  | "Red"
  | "Green"
  | "Yellow"
  | "Blue"
  | "Purple"
  | "Cyan"
  | "White";
export type StripIcon =
  | "None"
  | "Microphone"
  | "MusicNote"
  | "Guitar"
  | "PianoKeys"
  | "Headphones"
  | "Speaker"
  | "Radio"
  | "VideoCamera"
  | "Waveform";
export type ChannelSource =
  | { kind: "off" }
  | { kind: "input_channel"; channel_index: number };

export type Bus = {
  id: number;
  name: string;
  color: StripColor;
  icon: StripIcon;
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

export type ChannelRoute = {
  name: string;
  color: StripColor;
  icon: StripIcon;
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
