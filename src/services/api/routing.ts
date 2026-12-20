import { invokeTauri } from "./_client";
import type {
  BusType,
  ChannelSource,
  RoutingSnapshot,
  SendTapPoint,
  StripColor,
  StripIcon,
  StripLabel,
  StripTarget,
} from "@/features/routing/types";

export async function fetchRoutingSnapshot(): Promise<RoutingSnapshot> {
  return invokeTauri("get_routing_snapshot", null);
}

export async function setRouteToMaster(channelIndex: number, toMaster: boolean): Promise<void> {
  await invokeTauri("set_route_to_master", { channelIndex, toMaster });
}

export async function setChannelSource(channelIndex: number, source: ChannelSource): Promise<void> {
  await invokeTauri("set_channel_source", { channelIndex, source });
}

export async function applyInputPatch(
  expectedSources: ChannelSource[],
  sources: ChannelSource[],
): Promise<void> {
  await invokeTauri("apply_input_patch", { expectedSources, sources });
}

export async function setChannelName(channelIndex: number, name: string): Promise<void> {
  await invokeTauri("set_channel_name", { channelIndex, name });
}

export async function setChannelColor(channelIndex: number, color: StripColor): Promise<void> {
  await invokeTauri("set_channel_color", { channelIndex, color });
}

export async function setChannelIcon(channelIndex: number, icon: StripIcon): Promise<void> {
  await invokeTauri("set_channel_icon", { channelIndex, icon });
}

export async function setStripLabel(
  target: StripTarget,
  changes: Partial<StripLabel>,
): Promise<void> {
  await invokeTauri("set_strip_label", { target, changes });
}

export async function setSendEnabled(
  channelIndex: number,
  busIndex: number,
  enabled: boolean,
): Promise<void> {
  await invokeTauri("set_send_enabled", { channelIndex, busIndex, enabled });
}

export async function setSendTapPoint(
  channelIndex: number,
  busIndex: number,
  tapPoint: SendTapPoint,
): Promise<void> {
  await invokeTauri("set_send_tap_point", { channelIndex, busIndex, tapPoint });
}

export async function setSendLevel(
  channelIndex: number,
  busIndex: number,
  level: number,
): Promise<void> {
  await invokeTauri("set_send_level", { channelIndex, busIndex, level });
}

export async function setBusName(busIndex: number, name: string): Promise<void> {
  await invokeTauri("set_bus_name", { busIndex, name });
}

export async function setBusColor(busIndex: number, color: StripColor): Promise<void> {
  await invokeTauri("set_bus_color", { busIndex, color });
}

export async function setBusIcon(busIndex: number, icon: StripIcon): Promise<void> {
  await invokeTauri("set_bus_icon", { busIndex, icon });
}

export async function setBusType(busIndex: number, busType: BusType): Promise<void> {
  await invokeTauri("set_bus_type", { busIndex, busType });
}

export async function setBusToMaster(busIndex: number, toMaster: boolean): Promise<void> {
  await invokeTauri("set_bus_to_master", { busIndex, toMaster });
}
