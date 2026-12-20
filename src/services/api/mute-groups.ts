import { invokeTauri } from "./_client";
import type { MuteGroupsSnapshot } from "@/features/mute-groups/types";

export async function fetchMuteGroupsSnapshot(): Promise<MuteGroupsSnapshot> {
  return invokeTauri("get_mute_groups_snapshot", null);
}

export async function setMuteGroupName(
  groupIndex: number,
  name: string,
): Promise<void> {
  await invokeTauri("set_mute_group_name", { groupIndex, name });
}

export async function setMuteGroupActive(
  groupIndex: number,
  active: boolean,
): Promise<void> {
  await invokeTauri("set_mute_group_active", { groupIndex, active });
}

export async function setMuteGroupChannelMember(
  groupIndex: number,
  channelIndex: number,
  member: boolean,
): Promise<void> {
  await invokeTauri("set_mute_group_channel_member", {
    groupIndex,
    channelIndex,
    member,
  });
}

export async function setMuteGroupBusMember(
  groupIndex: number,
  busIndex: number,
  member: boolean,
): Promise<void> {
  await invokeTauri("set_mute_group_bus_member", { groupIndex, busIndex, member });
}
