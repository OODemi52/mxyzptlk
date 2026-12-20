import { create } from "zustand";

import type { MuteGroupsSnapshot } from "../types";
import {
  fetchMuteGroupsSnapshot,
  setMuteGroupActive as apiSetMuteGroupActive,
  setMuteGroupBusMember as apiSetMuteGroupBusMember,
  setMuteGroupChannelMember as apiSetMuteGroupChannelMember,
  setMuteGroupName as apiSetMuteGroupName,
} from "@/services/api/mute-groups";
import {
  describeCommandError,
  useCommandStatusStore,
} from "@/features/status/stores/command-status-store";
import { areWritesPaused, runWrite, writeLatest } from "@/services/latest-write";

type MuteGroupsStore = {
  snapshot: MuteGroupsSnapshot | null;
  selectedGroupIndex: number;
  setSnapshot: (snapshot: MuteGroupsSnapshot) => void;
  setSelectedGroupIndex: (index: number) => void;
  setGroupName: (groupIndex: number, name: string) => void;
  setGroupActive: (groupIndex: number, active: boolean) => void;
  setChannelMember: (
    groupIndex: number,
    channelIndex: number,
    member: boolean,
  ) => void;
  setBusMember: (groupIndex: number, busIndex: number, member: boolean) => void;
};

const updateGroup = (
  snapshot: MuteGroupsSnapshot,
  groupIndex: number,
  patch: Partial<MuteGroupsSnapshot["groups"][number]>,
): MuteGroupsSnapshot => ({
  ...snapshot,
  groups: snapshot.groups.map((group, index) =>
    index === groupIndex ? { ...group, ...patch } : group,
  ),
});

async function restoreMuteGroups(
  label: string,
  error: unknown,
): Promise<void> {
  console.error(`${label} failed`, error);
  useCommandStatusStore
    .getState()
    .show(`${label}: ${describeCommandError(error)}`);
  try {
    const snapshot = await fetchMuteGroupsSnapshot();
    useMuteGroupsStore.getState().setSnapshot(snapshot);
  } catch (refreshError) {
    console.error("Could not refresh mute groups", refreshError);
  }
}

export const useMuteGroupsStore = create<MuteGroupsStore>((setStore) => {
  const set = (
    update: Partial<MuteGroupsStore> | ((store: MuteGroupsStore) => Partial<MuteGroupsStore>),
  ) => {
    if (!areWritesPaused()) setStore(update);
  };
  return {
    snapshot: null,
    selectedGroupIndex: 0,
    setSnapshot: (snapshot) => setStore({ snapshot }),
    setSelectedGroupIndex: (selectedGroupIndex) => setStore({ selectedGroupIndex }),
    setGroupName: (groupIndex, name) => {
      writeLatest(
        `mute-group:${groupIndex}:name`,
        () => apiSetMuteGroupName(groupIndex, name),
        (error) => restoreMuteGroups("Mute-group name", error),
      );
      set((store) =>
        store.snapshot
          ? { snapshot: updateGroup(store.snapshot, groupIndex, { name }) }
          : {},
      );
    },
    setGroupActive: (groupIndex, active) => {
      runWrite(
        `mute-group:${groupIndex}:active`,
        () => apiSetMuteGroupActive(groupIndex, active),
        (error) => restoreMuteGroups("Mute group", error),
      );
      set((store) =>
        store.snapshot
          ? { snapshot: updateGroup(store.snapshot, groupIndex, { active }) }
          : {},
      );
    },
    setChannelMember: (groupIndex, channelIndex, member) => {
      runWrite(
        `mute-group:${groupIndex}:channel:${channelIndex}`,
        () => apiSetMuteGroupChannelMember(groupIndex, channelIndex, member),
        (error) => restoreMuteGroups("Mute-group channel", error),
      );
      set((store) => {
        if (!store.snapshot) {
          return {};
        }
        const group = store.snapshot.groups[groupIndex];
        if (!group) {
          return {};
        }
        const channels = [...group.channels];
        channels[channelIndex] = member;
        return {
          snapshot: updateGroup(store.snapshot, groupIndex, { channels }),
        };
      });
    },
    setBusMember: (groupIndex, busIndex, member) => {
      runWrite(
        `mute-group:${groupIndex}:bus:${busIndex}`,
        () => apiSetMuteGroupBusMember(groupIndex, busIndex, member),
        (error) => restoreMuteGroups("Mute-group bus", error),
      );
      set((store) => {
        if (!store.snapshot) {
          return {};
        }
        const group = store.snapshot.groups[groupIndex];
        if (!group) {
          return {};
        }
        const buses = [...group.buses];
        buses[busIndex] = member;
        return {
          snapshot: updateGroup(store.snapshot, groupIndex, { buses }),
        };
      });
    },
  };
});
