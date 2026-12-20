import { invokeTauri } from "./_client";
import type { LinkingSnapshot } from "@/features/routing/types";

export async function fetchLinkingSnapshot(): Promise<LinkingSnapshot> {
  return invokeTauri("get_linking_snapshot", null);
}

export async function setChannelLinked(
  channelIndex: number,
  linked: boolean,
): Promise<void> {
  await invokeTauri("set_channel_linked", { channelIndex, linked });
}

export async function setBusLinked(
  busIndex: number,
  linked: boolean,
): Promise<void> {
  await invokeTauri("set_bus_linked", { busIndex, linked });
}
