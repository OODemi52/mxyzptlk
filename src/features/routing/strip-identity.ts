import type { SelectionTarget } from "@/features/selection/stores/selection-store";

import type { Bus, ChannelRoute, RoutingSnapshot, StripColor, StripIcon } from "./types";

export type ResolvedStripIdentity = {
  kind: "channel" | "bus" | "master";
  name: string;
  secondaryLabel: string;
  color: StripColor;
  icon: StripIcon;
};

export function getDefaultChannelName(index: number): string {
  return `Channel ${index + 1}`;
}

export function getDefaultBusName(index: number): string {
  return `Bus ${index + 1}`;
}

export function getChannelDisplayName(
  route: ChannelRoute | null | undefined,
  index: number,
): string {
  const next = route?.name?.trim();
  return next && next.length > 0 ? next : getDefaultChannelName(index);
}

export function getBusDisplayName(bus: Bus | null | undefined, index: number): string {
  const next = bus?.name?.trim();
  return next && next.length > 0 ? next : getDefaultBusName(index);
}

// Truncated send names often share a prefix. Show the number once for
// default labels and keep it alongside custom names.
export function getSendIdentity(kind: "channel" | "bus", index: number, name: string) {
  const slot = kind === "channel" ? `CH ${index + 1}` : getDefaultBusName(index);
  const custom =
    name !== slot &&
    !(kind === "channel" && (name === getDefaultChannelName(index) || name === `Ch ${index + 1}`));
  return { slot, custom, title: custom ? `${slot} · ${name}` : slot };
}

export function getChannelDisplayColor(route: ChannelRoute | null | undefined): StripColor {
  return route?.color ?? "Blue";
}

export function getChannelDisplayIcon(route: ChannelRoute | null | undefined): StripIcon {
  return route?.icon ?? "Microphone";
}

export function getBusDisplayColor(bus: Bus | null | undefined): StripColor {
  return bus?.color ?? "Cyan";
}

export function getBusDisplayIcon(bus: Bus | null | undefined): StripIcon {
  return bus?.icon ?? "Speaker";
}

export function getResolvedSelectionIdentity(
  snapshot: RoutingSnapshot | null,
  target: SelectionTarget,
): ResolvedStripIdentity {
  if (target.kind === "channel") {
    const route = snapshot?.channel_routes[target.index];
    return {
      kind: "channel",
      name: getChannelDisplayName(route, target.index),
      secondaryLabel: `CH ${target.index + 1}`,
      color: getChannelDisplayColor(route),
      icon: getChannelDisplayIcon(route),
    };
  }

  if (target.kind === "bus") {
    const bus = snapshot?.buses[target.index];
    return {
      kind: "bus",
      name: getBusDisplayName(bus, target.index),
      secondaryLabel: `BUS ${target.index + 1}`,
      color: getBusDisplayColor(bus),
      icon: getBusDisplayIcon(bus),
    };
  }

  return {
    kind: "master",
    name: "Main LR",
    secondaryLabel: "MASTER",
    color: "Yellow",
    icon: "Speaker",
  };
}
