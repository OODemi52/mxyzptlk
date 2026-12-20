import type { ChannelSource } from "./types";
import type { InputStatusSnapshot } from "@/features/meter/types/meter";

export function isChannelSourceActive(
  source: ChannelSource | null | undefined,
  input: InputStatusSnapshot | null | undefined,
): boolean {
  if (!source || source.kind === "off") {
    return false;
  }
  if (!input) {
    return true;
  }
  return input.connected && source.channel_index < input.channels;
}

export function getChannelSourceLabel(source: ChannelSource): string {
  switch (source.kind) {
    case "off":
      return "Off";
    case "input_channel":
      return `Input ${source.channel_index + 1}`;
  }
}

export function getDefaultChannelSource(channelIndex: number): ChannelSource {
  return {
    kind: "input_channel",
    channel_index: channelIndex,
  };
}

export function getSourceOptionCount(
  connectedInputChannels: number,
  assignedSources: ChannelSource[],
  fallbackChannelCount: number,
): number {
  const highestAssignedInput = assignedSources.reduce((max, source) => {
    if (source.kind !== "input_channel") {
      return max;
    }
    return Math.max(max, source.channel_index + 1);
  }, 0);

  return Math.max(connectedInputChannels, highestAssignedInput, fallbackChannelCount, 1);
}
