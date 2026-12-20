import { create } from "zustand";

import type { LinkingSnapshot } from "@/features/routing/types";
import {
  fetchLinkingSnapshot,
  setBusLinked as apiSetBusLinked,
  setChannelLinked as apiSetChannelLinked,
} from "@/services/api/linking";
import { appQueryClient } from "@/provider";
import { areWritesPaused, runWrite } from "@/services/latest-write";
import {
  describeCommandError,
  useCommandStatusStore,
} from "@/features/status/stores/command-status-store";

type LinkingStore = {
  snapshot: LinkingSnapshot | null;
  setSnapshot: (snapshot: LinkingSnapshot) => void;
  setChannelLinked: (channelIndex: number, linked: boolean) => void;
  setBusLinked: (busIndex: number, linked: boolean) => void;
};

const updatePair = (values: boolean[], index: number, linked: boolean) => {
  const next = [...values];
  const pairStart = index - (index % 2);
  if (pairStart < next.length) {
    next[pairStart] = linked;
  }
  if (pairStart + 1 < next.length) {
    next[pairStart + 1] = linked;
  }
  return next;
};

const invalidateDependentSnapshots = async () => {
  await Promise.all([
    appQueryClient.invalidateQueries({ queryKey: ["linking-snapshot"] }),
    appQueryClient.invalidateQueries({ queryKey: ["engine-state"] }),
    appQueryClient.invalidateQueries({ queryKey: ["routing-snapshot"] }),
  ]);
};

async function restoreLinking(label: string, error: unknown): Promise<void> {
  console.error(`${label} failed`, error);
  useCommandStatusStore
    .getState()
    .show(`${label}: ${describeCommandError(error)}`);
  await fetchLinkingSnapshot()
    .then((snapshot) => useLinkingStore.getState().setSnapshot(snapshot))
    .catch((refreshError) =>
      console.error("Could not refresh linking controls", refreshError),
    );
}

export const useLinkingStore = create<LinkingStore>((setStore) => {
  const set = (
    update: Partial<LinkingStore> | ((store: LinkingStore) => Partial<LinkingStore>),
  ) => {
    if (!areWritesPaused()) setStore(update);
  };
  return {
    snapshot: null,
    setSnapshot: (snapshot) => setStore({ snapshot }),
    setChannelLinked: (channelIndex, linked) => {
      runWrite(
        `linking:channel:${channelIndex - (channelIndex % 2)}`,
        () => apiSetChannelLinked(channelIndex, linked).then(invalidateDependentSnapshots),
        (error) => restoreLinking("Channel linking", error),
      );
      set((store) =>
        store.snapshot
          ? {
              snapshot: {
                ...store.snapshot,
                channels: updatePair(
                  store.snapshot.channels,
                  channelIndex,
                  linked,
                ),
              },
            }
          : {},
      );
    },
    setBusLinked: (busIndex, linked) => {
      runWrite(
        `linking:bus:${busIndex - (busIndex % 2)}`,
        () => apiSetBusLinked(busIndex, linked).then(invalidateDependentSnapshots),
        (error) => restoreLinking("Bus linking", error),
      );
      set((store) =>
        store.snapshot
          ? {
              snapshot: {
                ...store.snapshot,
                buses: updatePair(store.snapshot.buses, busIndex, linked),
              },
            }
          : {},
      );
    },
  };
});
