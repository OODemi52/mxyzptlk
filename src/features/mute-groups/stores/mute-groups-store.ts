import { create } from "zustand";

import type { MuteGroupsSnapshot } from "../types";
import {
  setMuteGroupActive as apiSetMuteGroupActive,
  setMuteGroupBusMember as apiSetMuteGroupBusMember,
  setMuteGroupChannelMember as apiSetMuteGroupChannelMember,
  setMuteGroupName as apiSetMuteGroupName,
} from "@/services/api/mute-groups";
import { reportMixWriteFailure } from "@/features/status/stores/command-status-store";
import { areWritesPaused, needsMixSync, runWrite, writeLatest } from "@/services/latest-write";

type MuteGroupsStore = {
  snapshot: MuteGroupsSnapshot | null;
  selectedGroupIndex: number;
  setSnapshot: (snapshot: MuteGroupsSnapshot) => void;
  setSelectedGroupIndex: (index: number) => void;
  setGroupName: (groupIndex: number, name: string) => void;
  setGroupActive: (groupIndex: number, active: boolean) => void;
  setChannelMember: (groupIndex: number, channelIndex: number, member: boolean) => void;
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
        (error) => reportMixWriteFailure("Mute-group name", error),
      );
      set((store) =>
        store.snapshot ? { snapshot: updateGroup(store.snapshot, groupIndex, { name }) } : {},
      );
    },
    setGroupActive: (groupIndex, requested) => {
      const stale = needsMixSync();
      const active = stale || requested;
      const update = ({ snapshot }: MuteGroupsStore) =>
        snapshot ? { snapshot: updateGroup(snapshot, groupIndex, { active }) } : {};
      runWrite(
        `mute-group:${groupIndex}:active`,
        async () => {
          if (!active && needsMixSync()) return;
          await apiSetMuteGroupActive(groupIndex, active);
          if (stale) setStore(update);
        },
        (error) => reportMixWriteFailure("Mute group", error),
        { muteWhenStale: true },
      );
      if (!stale) set(update);
    },
    setChannelMember: (groupIndex, channelIndex, member) => {
      runWrite(
        `mute-group:${groupIndex}:channel:${channelIndex}`,
        () => apiSetMuteGroupChannelMember(groupIndex, channelIndex, member),
        (error) => reportMixWriteFailure("Mute-group channel", error),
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
        (error) => reportMixWriteFailure("Mute-group bus", error),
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
