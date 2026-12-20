import { create } from "zustand";

import type { RoutingSnapshot } from "../types";
import { getFixedPairPartner, isLinkedAtIndex } from "@/features/linking/pairs";
import { useLinkingStore } from "@/features/linking/stores/linking-store";
import {
  setChannelColor as apiSetChannelColor,
  setChannelIcon as apiSetChannelIcon,
  setChannelName as apiSetChannelName,
  setStripLabel as apiSetStripLabel,
  setChannelSource as apiSetChannelSource,
  setBusColor as apiSetBusColor,
  setBusIcon as apiSetBusIcon,
  setRouteToMaster as apiSetRouteToMaster,
  setSendEnabled as apiSetSendEnabled,
  setSendLevel as apiSetSendLevel,
  setSendTapPoint as apiSetSendTapPoint,
  setBusName as apiSetBusName,
  setBusType as apiSetBusType,
  setBusToMaster as apiSetBusToMaster,
} from "@/services/api/routing";
import type { BusType, ChannelSource, SendTapPoint } from "../types";
import type { StripColor, StripIcon, StripLabel, StripTarget } from "../types";
import { areWritesPaused, runWrite, writeLatest } from "@/services/latest-write";
import {
  describeCommandError,
  reportMixWriteFailure,
  useCommandStatusStore,
} from "@/features/status/stores/command-status-store";

type RoutingStore = {
  snapshot: RoutingSnapshot | null;
  selectedChannelIndex: number;
  sendsOnFaderActive: boolean;
  setSnapshot: (snapshot: RoutingSnapshot) => void;
  setSelectedChannelIndex: (index: number) => void;
  setSendsOnFaderActive: (active: boolean) => void;
  setChannelSource: (channelIndex: number, source: ChannelSource) => void;
  setChannelName: (channelIndex: number, name: string) => void;
  setChannelColor: (channelIndex: number, color: StripColor) => void;
  setChannelIcon: (channelIndex: number, icon: StripIcon) => void;
  setStripLabel: (target: StripTarget, changes: Partial<StripLabel>) => Promise<boolean>;
  setRouteToMaster: (channelIndex: number, toMaster: boolean) => void;
  setSendEnabled: (channelIndex: number, busIndex: number, enabled: boolean) => void;
  setSendTapPoint: (channelIndex: number, busIndex: number, tapPoint: SendTapPoint) => void;
  setSendLevel: (channelIndex: number, busIndex: number, level: number) => void;
  setBusName: (busIndex: number, name: string) => void;
  setBusColor: (busIndex: number, color: StripColor) => void;
  setBusIcon: (busIndex: number, icon: StripIcon) => void;
  setBusType: (busIndex: number, busType: BusType) => void;
  setBusToMaster: (busIndex: number, toMaster: boolean) => void;
};

const updateSend = (
  snapshot: RoutingSnapshot,
  channelIndex: number,
  busIndex: number,
  patch: Partial<RoutingSnapshot["channel_routes"][number]["sends"][number]>,
): RoutingSnapshot => {
  const channel_routes = snapshot.channel_routes.map((route, routeIndex) => {
    if (routeIndex !== channelIndex) {
      return route;
    }

    const sends = route.sends.map((send, sendIndex) =>
      sendIndex === busIndex ? { ...send, ...patch } : send,
    );

    return { ...route, sends };
  });

  return { ...snapshot, channel_routes };
};

const updateRoute = (
  snapshot: RoutingSnapshot,
  channelIndex: number,
  patch: Partial<RoutingSnapshot["channel_routes"][number]>,
): RoutingSnapshot => {
  const channel_routes = snapshot.channel_routes.map((route, routeIndex) =>
    routeIndex === channelIndex ? { ...route, ...patch } : route,
  );

  return { ...snapshot, channel_routes };
};

const updateLinkedRoute = (
  snapshot: RoutingSnapshot,
  channelIndex: number,
  patch: Partial<RoutingSnapshot["channel_routes"][number]>,
): RoutingSnapshot => {
  const next = updateRoute(snapshot, channelIndex, patch);
  const links = useLinkingStore.getState().snapshot?.channels;
  if (!isLinkedAtIndex(links, channelIndex)) {
    return next;
  }
  const partner = getFixedPairPartner(channelIndex, snapshot.channel_routes.length);
  return partner === null ? next : updateRoute(next, partner, patch);
};

const updateChannelSource = (
  snapshot: RoutingSnapshot,
  channelIndex: number,
  source: ChannelSource,
): RoutingSnapshot => {
  const channel_sources = [...snapshot.channel_sources];
  channel_sources[channelIndex] = source;
  return { ...snapshot, channel_sources };
};

const updateChannelIdentity = (
  snapshot: RoutingSnapshot,
  channelIndex: number,
  patch: Partial<RoutingSnapshot["channel_routes"][number]>,
): RoutingSnapshot => updateRoute(snapshot, channelIndex, patch);

const updateBus = (
  snapshot: RoutingSnapshot,
  busIndex: number,
  patch: Partial<RoutingSnapshot["buses"][number]>,
): RoutingSnapshot => {
  const buses = snapshot.buses.map((bus, index) =>
    index === busIndex ? { ...bus, ...patch } : bus,
  );

  return { ...snapshot, buses };
};

const updateLinkedBus = (
  snapshot: RoutingSnapshot,
  busIndex: number,
  patch: Partial<RoutingSnapshot["buses"][number]>,
): RoutingSnapshot => {
  const next = updateBus(snapshot, busIndex, patch);
  const links = useLinkingStore.getState().snapshot?.buses;
  if (!isLinkedAtIndex(links, busIndex)) {
    return next;
  }
  const partner = getFixedPairPartner(busIndex, snapshot.buses.length);
  return partner === null ? next : updateBus(next, partner, patch);
};

function runRoutingWrite(label: string, write: () => Promise<void>): void {
  runWrite(`routing:${label}`, write, (error) => reportMixWriteFailure(label, error));
}

export const useRoutingStore = create<RoutingStore>((setStore) => {
  const set = (
    update: Partial<RoutingStore> | ((store: RoutingStore) => Partial<RoutingStore>),
  ) => {
    if (!areWritesPaused()) setStore(update);
  };
  return {
    snapshot: null,
    selectedChannelIndex: 0,
    sendsOnFaderActive: false,
    setSnapshot: (snapshot) => setStore({ snapshot }),
    setSelectedChannelIndex: (selectedChannelIndex) => setStore({ selectedChannelIndex }),
    setSendsOnFaderActive: (sendsOnFaderActive) => setStore({ sendsOnFaderActive }),
    setChannelSource: (channelIndex, source) => {
      runRoutingWrite("Channel source", () => apiSetChannelSource(channelIndex, source));
      set((store) =>
        store.snapshot
          ? {
              snapshot: updateChannelSource(store.snapshot, channelIndex, source),
            }
          : {},
      );
    },
    setChannelName: (channelIndex, name) => {
      writeLatest(
        `routing:channel:${channelIndex}:name`,
        () => apiSetChannelName(channelIndex, name),
        (error) => reportMixWriteFailure("Channel name", error),
      );
      set((store) =>
        store.snapshot
          ? {
              snapshot: updateChannelIdentity(store.snapshot, channelIndex, {
                name,
              }),
            }
          : {},
      );
    },
    setChannelColor: (channelIndex, color) => {
      runRoutingWrite("Channel color", () => apiSetChannelColor(channelIndex, color));
      set((store) =>
        store.snapshot
          ? {
              snapshot: updateChannelIdentity(store.snapshot, channelIndex, {
                color,
              }),
            }
          : {},
      );
    },
    setChannelIcon: (channelIndex, icon) => {
      runRoutingWrite("Channel icon", () => apiSetChannelIcon(channelIndex, icon));
      set((store) =>
        store.snapshot
          ? {
              snapshot: updateChannelIdentity(store.snapshot, channelIndex, {
                icon,
              }),
            }
          : {},
      );
    },
    setStripLabel: (target, changes) => {
      if (areWritesPaused()) {
        useCommandStatusStore.getState().show("The mix is changing. Try editing this label again.");
        return Promise.resolve(false);
      }
      // Save a dialog edit as one operation. Consecutive changes in Setup
      // are serialized per strip and applied only after Rust accepts them.
      return new Promise<boolean>((resolve) => {
        runWrite(
          `routing:${target.kind}:${target.index}:label`,
          async () => {
            await apiSetStripLabel(target, changes);
            setStore(({ snapshot }) =>
              snapshot
                ? {
                    snapshot:
                      target.kind === "channel"
                        ? updateChannelIdentity(snapshot, target.index, changes)
                        : updateBus(snapshot, target.index, changes),
                  }
                : {},
            );
            resolve(true);
          },
          (error) => {
            // Label edits publish only after success. Preserve the unsaved
            // dialog draft on validation errors without refreshing the mix.
            useCommandStatusStore.getState().show("Strip label · " + describeCommandError(error));
            resolve(false);
          },
        );
      });
    },
    setRouteToMaster: (channelIndex, toMaster) => {
      runRoutingWrite("Master routing", () => apiSetRouteToMaster(channelIndex, toMaster));
      set((store) =>
        store.snapshot
          ? {
              snapshot: updateLinkedRoute(store.snapshot, channelIndex, {
                to_master: toMaster,
              }),
            }
          : {},
      );
    },
    setSendEnabled: (channelIndex, busIndex, enabled) => {
      runRoutingWrite("Send enable", () => apiSetSendEnabled(channelIndex, busIndex, enabled));
      set((store) =>
        store.snapshot
          ? {
              snapshot: updateSend(store.snapshot, channelIndex, busIndex, {
                enabled,
              }),
            }
          : {},
      );
    },
    setSendTapPoint: (channelIndex, busIndex, tapPoint) => {
      runRoutingWrite("Send tap point", () => apiSetSendTapPoint(channelIndex, busIndex, tapPoint));
      set((store) =>
        store.snapshot
          ? {
              snapshot: updateSend(store.snapshot, channelIndex, busIndex, {
                tap_point: tapPoint,
              }),
            }
          : {},
      );
    },
    setSendLevel: (channelIndex, busIndex, level) => {
      writeLatest(
        `routing:channel:${channelIndex}:send:${busIndex}`,
        () => apiSetSendLevel(channelIndex, busIndex, level),
        (error) => reportMixWriteFailure("Send level", error),
      );
      set((store) => {
        if (!store.snapshot) {
          return {};
        }

        const maxGain = store.snapshot.buses[busIndex]?.max_send_gain ?? 1;
        const clamped = Math.min(Math.max(level, 0), maxGain);

        return {
          snapshot: updateSend(store.snapshot, channelIndex, busIndex, {
            level: clamped,
          }),
        };
      });
    },
    setBusName: (busIndex, name) => {
      writeLatest(
        `routing:bus:${busIndex}:name`,
        () => apiSetBusName(busIndex, name),
        (error) => reportMixWriteFailure("Bus name", error),
      );
      set((store) =>
        store.snapshot ? { snapshot: updateBus(store.snapshot, busIndex, { name }) } : {},
      );
    },
    setBusColor: (busIndex, color) => {
      runRoutingWrite("Bus color", () => apiSetBusColor(busIndex, color));
      set((store) =>
        store.snapshot ? { snapshot: updateBus(store.snapshot, busIndex, { color }) } : {},
      );
    },
    setBusIcon: (busIndex, icon) => {
      runRoutingWrite("Bus icon", () => apiSetBusIcon(busIndex, icon));
      set((store) =>
        store.snapshot ? { snapshot: updateBus(store.snapshot, busIndex, { icon }) } : {},
      );
    },
    setBusType: (busIndex, busType) => {
      runRoutingWrite("Bus type", () => apiSetBusType(busIndex, busType));
      set((store) =>
        store.snapshot
          ? {
              snapshot: updateBus(store.snapshot, busIndex, {
                bus_type: busType,
              }),
            }
          : {},
      );
    },
    setBusToMaster: (busIndex, toMaster) => {
      runRoutingWrite("Bus master routing", () => apiSetBusToMaster(busIndex, toMaster));
      set((store) =>
        store.snapshot
          ? {
              snapshot: updateLinkedBus(store.snapshot, busIndex, {
                to_master: toMaster,
              }),
            }
          : {},
      );
    },
  };
});
