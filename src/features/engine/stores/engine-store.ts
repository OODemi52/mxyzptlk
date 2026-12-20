import { createWithEqualityFn } from "zustand/traditional";

import {
  setChannelGainDb as apiSetChannelGainDb,
  setChannelInputGainDb as apiSetChannelInputGainDb,
  setChannelSolo as apiSetChannelSolo,
  clearSolos as apiClearSolos,
  setChannelMute as apiSetChannelMute,
  setChannelPan as apiSetChannelPan,
  setChannelPolarityInverted as apiSetChannelPolarityInverted,
  setMasterGainDb as apiSetMasterGainDb,
  setMasterLimiterThresholdDb as apiSetMasterLimiterThresholdDb,
  setMasterMute as apiSetMasterMute,
  setBusGainDb as apiSetBusGainDb,
  setBusMute as apiSetBusMute,
  setBusSolo as apiSetBusSolo,
  setBusPan as apiSetBusPan,
  setBusPolarityInverted as apiSetBusPolarityInverted,
  setMonitorGainDb as apiSetMonitorGainDb,
  setMonitorMute as apiSetMonitorMute,
  setSoloMode as apiSetSoloMode,
} from "@/services/api/mixer";
import {
  setChannelEqBandEnabled as apiSetChannelEqBandEnabled,
  setChannelEqBandType as apiSetChannelEqBandType,
  setChannelEqBandFrequencyHz as apiSetChannelEqBandFrequencyHz,
  setChannelEqBandGainDb as apiSetChannelEqBandGainDb,
  setChannelEqBandQ as apiSetChannelEqBandQ,
  setBusEqBandEnabled as apiSetBusEqBandEnabled,
  setBusEqBandType as apiSetBusEqBandType,
  setBusEqBandFrequencyHz as apiSetBusEqBandFrequencyHz,
  setBusEqBandGainDb as apiSetBusEqBandGainDb,
  setBusEqBandQ as apiSetBusEqBandQ,
} from "@/services/api/eq";
import {
  setChannelCompressorEnabled as apiSetChannelCompressorEnabled,
  setChannelCompressorThresholdDb as apiSetChannelCompressorThresholdDb,
  setChannelCompressorRatio as apiSetChannelCompressorRatio,
  setChannelCompressorAttackMs as apiSetChannelCompressorAttackMs,
  setChannelCompressorReleaseMs as apiSetChannelCompressorReleaseMs,
  setChannelCompressorMakeupDb as apiSetChannelCompressorMakeupDb,
  setChannelCompressorDetectorMode as apiSetChannelCompressorDetectorMode,
  setChannelCompressorKneeDb as apiSetChannelCompressorKneeDb,
  setChannelCompressorSidechainHpfHz as apiSetChannelCompressorSidechainHpfHz,
  setChannelExpanderEnabled as apiSetChannelExpanderEnabled,
  setChannelExpanderThresholdDb as apiSetChannelExpanderThresholdDb,
  setChannelExpanderRatio as apiSetChannelExpanderRatio,
  setChannelExpanderAttackMs as apiSetChannelExpanderAttackMs,
  setChannelExpanderHoldMs as apiSetChannelExpanderHoldMs,
  setChannelExpanderReleaseMs as apiSetChannelExpanderReleaseMs,
  setChannelExpanderRangeDb as apiSetChannelExpanderRangeDb,
  setChannelExpanderDetectorMode as apiSetChannelExpanderDetectorMode,
  setChannelExpanderSidechainHpfHz as apiSetChannelExpanderSidechainHpfHz,
  setBusCompressorEnabled as apiSetBusCompressorEnabled,
  setBusCompressorThresholdDb as apiSetBusCompressorThresholdDb,
  setBusCompressorRatio as apiSetBusCompressorRatio,
  setBusCompressorAttackMs as apiSetBusCompressorAttackMs,
  setBusCompressorReleaseMs as apiSetBusCompressorReleaseMs,
  setBusCompressorMakeupDb as apiSetBusCompressorMakeupDb,
  setBusCompressorDetectorMode as apiSetBusCompressorDetectorMode,
  setBusCompressorKneeDb as apiSetBusCompressorKneeDb,
  setBusCompressorSidechainHpfHz as apiSetBusCompressorSidechainHpfHz,
  setBusExpanderEnabled as apiSetBusExpanderEnabled,
  setBusExpanderThresholdDb as apiSetBusExpanderThresholdDb,
  setBusExpanderRatio as apiSetBusExpanderRatio,
  setBusExpanderAttackMs as apiSetBusExpanderAttackMs,
  setBusExpanderHoldMs as apiSetBusExpanderHoldMs,
  setBusExpanderReleaseMs as apiSetBusExpanderReleaseMs,
  setBusExpanderRangeDb as apiSetBusExpanderRangeDb,
  setBusExpanderDetectorMode as apiSetBusExpanderDetectorMode,
  setBusExpanderSidechainHpfHz as apiSetBusExpanderSidechainHpfHz,
} from "@/services/api/dynamics";
import type {
  BusSnapshot,
  ChannelSnapshot,
  EngineStateSnapshot,
  SoloMode,
} from "../types";
import type { SignalSnapshot } from "@/features/meter/types/meter";
import { getFixedPairPartner, isLinkedAtIndex } from "@/features/linking/pairs";
import { useLinkingStore } from "@/features/linking/stores/linking-store";
import { fetchEngineState } from "@/services/api/engine";
import { areWritesPaused, runWrite, writeLatest } from "@/services/latest-write";
import {
  describeCommandError,
  useCommandStatusStore,
} from "@/features/status/stores/command-status-store";

type EngineStore = {
  state: EngineStateSnapshot | null;
  signal: SignalSnapshot | null;
  setState: (state: EngineStateSnapshot) => void;
  setSignal: (snapshot: SignalSnapshot) => void;
  setChannelGain: (index: number, gainDb: number) => void;
  setChannelInputGain: (index: number, gainDb: number) => void;
  setChannelSolo: (index: number, solo: boolean) => void;
  clearSolos: () => void;
  setChannelMute: (index: number, muted: boolean) => void;
  setChannelPan: (index: number, pan: number) => void;
  setChannelPolarityInverted: (index: number, inverted: boolean) => void;
  setChannelEqBandEnabled: (
    index: number,
    bandIndex: number,
    enabled: boolean,
  ) => void;
  setChannelEqBandType: (
    index: number,
    bandIndex: number,
    bandType: ChannelSnapshot["eq_bands"][number]["band_type"],
  ) => void;
  setChannelEqBandFrequencyHz: (
    index: number,
    bandIndex: number,
    frequencyHz: number,
  ) => void;
  setChannelEqBandGainDb: (
    index: number,
    bandIndex: number,
    gainDb: number,
  ) => void;
  setChannelEqBandQ: (index: number, bandIndex: number, q: number) => void;
  setChannelCompressorEnabled: (index: number, enabled: boolean) => void;
  setChannelCompressorThresholdDb: (index: number, thresholdDb: number) => void;
  setChannelCompressorRatio: (index: number, ratio: number) => void;
  setChannelCompressorAttackMs: (index: number, attackMs: number) => void;
  setChannelCompressorReleaseMs: (index: number, releaseMs: number) => void;
  setChannelCompressorMakeupDb: (index: number, makeupDb: number) => void;
  setChannelCompressorDetectorMode: (
    index: number,
    mode: ChannelSnapshot["compressor_detector_mode"],
  ) => void;
  setChannelCompressorKneeDb: (index: number, kneeDb: number) => void;
  setChannelCompressorSidechainHpfHz: (
    index: number,
    frequencyHz: number,
  ) => void;
  setChannelExpanderEnabled: (index: number, enabled: boolean) => void;
  setChannelExpanderThresholdDb: (index: number, thresholdDb: number) => void;
  setChannelExpanderRatio: (index: number, ratio: number) => void;
  setChannelExpanderAttackMs: (index: number, attackMs: number) => void;
  setChannelExpanderHoldMs: (index: number, holdMs: number) => void;
  setChannelExpanderReleaseMs: (index: number, releaseMs: number) => void;
  setChannelExpanderRangeDb: (index: number, rangeDb: number) => void;
  setChannelExpanderDetectorMode: (
    index: number,
    mode: ChannelSnapshot["expander_detector_mode"],
  ) => void;
  setChannelExpanderSidechainHpfHz: (
    index: number,
    frequencyHz: number,
  ) => void;
  setMasterGain: (gainDb: number) => void;
  setMasterMute: (muted: boolean) => void;
  setMasterLimiterThresholdDb: (thresholdDb: number) => void;
  setSoloMode: (mode: SoloMode) => void;
  setMonitorGain: (gainDb: number) => void;
  setMonitorMute: (muted: boolean) => void;
  setBusGain: (index: number, gainDb: number) => void;
  setBusMute: (index: number, muted: boolean) => void;
  setBusSolo: (index: number, solo: boolean) => void;
  setBusPan: (index: number, pan: number) => void;
  setBusPolarityInverted: (index: number, inverted: boolean) => void;
  setBusCompressorEnabled: (index: number, enabled: boolean) => void;
  setBusCompressorThresholdDb: (index: number, thresholdDb: number) => void;
  setBusCompressorRatio: (index: number, ratio: number) => void;
  setBusCompressorAttackMs: (index: number, attackMs: number) => void;
  setBusCompressorReleaseMs: (index: number, releaseMs: number) => void;
  setBusCompressorMakeupDb: (index: number, makeupDb: number) => void;
  setBusCompressorDetectorMode: (
    index: number,
    mode: BusSnapshot["compressor_detector_mode"],
  ) => void;
  setBusCompressorKneeDb: (index: number, kneeDb: number) => void;
  setBusCompressorSidechainHpfHz: (index: number, frequencyHz: number) => void;
  setBusExpanderEnabled: (index: number, enabled: boolean) => void;
  setBusExpanderThresholdDb: (index: number, thresholdDb: number) => void;
  setBusExpanderRatio: (index: number, ratio: number) => void;
  setBusExpanderAttackMs: (index: number, attackMs: number) => void;
  setBusExpanderHoldMs: (index: number, holdMs: number) => void;
  setBusExpanderReleaseMs: (index: number, releaseMs: number) => void;
  setBusExpanderRangeDb: (index: number, rangeDb: number) => void;
  setBusExpanderDetectorMode: (
    index: number,
    mode: BusSnapshot["expander_detector_mode"],
  ) => void;
  setBusExpanderSidechainHpfHz: (index: number, frequencyHz: number) => void;
  setBusEqBandEnabled: (
    index: number,
    bandIndex: number,
    enabled: boolean,
  ) => void;
  setBusEqBandType: (
    index: number,
    bandIndex: number,
    bandType: BusSnapshot["eq_bands"][number]["band_type"],
  ) => void;
  setBusEqBandFrequencyHz: (
    index: number,
    bandIndex: number,
    frequencyHz: number,
  ) => void;
  setBusEqBandGainDb: (
    index: number,
    bandIndex: number,
    gainDb: number,
  ) => void;
  setBusEqBandQ: (index: number, bandIndex: number, q: number) => void;
};

const updateChannel = (
  state: EngineStateSnapshot,
  index: number,
  patch: Partial<ChannelSnapshot>,
) => {
  const channels = [...state.channels];
  channels[index] = { ...channels[index], ...patch };
  return { ...state, channels };
};

const updateChannelEqBand = (
  state: EngineStateSnapshot,
  index: number,
  bandIndex: number,
  patch: Partial<ChannelSnapshot["eq_bands"][number]>,
) => {
  const channels = [...state.channels];
  const channel = channels[index];
  if (!channel) {
    return state;
  }
  const eqBands = [...channel.eq_bands];
  if (!eqBands[bandIndex]) {
    return state;
  }
  eqBands[bandIndex] = { ...eqBands[bandIndex], ...patch };
  channels[index] = { ...channel, eq_bands: eqBands };
  return { ...state, channels };
};

const updateBus = (
  state: EngineStateSnapshot,
  index: number,
  patch: Partial<BusSnapshot>,
) => {
  const buses = [...state.buses];
  buses[index] = { ...buses[index], ...patch };
  return { ...state, buses };
};

const updateLinkedChannel = (
  state: EngineStateSnapshot,
  index: number,
  patch: Partial<ChannelSnapshot>,
) => {
  const next = updateChannel(state, index, patch);
  const links = useLinkingStore.getState().snapshot?.channels;
  if (!isLinkedAtIndex(links, index)) {
    return next;
  }
  const partner = getFixedPairPartner(index, state.channels.length);
  return partner === null ? next : updateChannel(next, partner, patch);
};

const updateLinkedBus = (
  state: EngineStateSnapshot,
  index: number,
  patch: Partial<BusSnapshot>,
) => {
  const next = updateBus(state, index, patch);
  const links = useLinkingStore.getState().snapshot?.buses;
  if (!isLinkedAtIndex(links, index)) {
    return next;
  }
  const partner = getFixedPairPartner(index, state.buses.length);
  return partner === null ? next : updateBus(next, partner, patch);
};

const updateBusEqBand = (
  state: EngineStateSnapshot,
  index: number,
  bandIndex: number,
  patch: Partial<BusSnapshot["eq_bands"][number]>,
) => {
  const buses = [...state.buses];
  const bus = buses[index];
  if (!bus) {
    return state;
  }
  const eqBands = [...bus.eq_bands];
  if (!eqBands[bandIndex]) {
    return state;
  }
  eqBands[bandIndex] = { ...eqBands[bandIndex], ...patch };
  buses[index] = { ...bus, eq_bands: eqBands };
  return { ...state, buses };
};

const clearAllSolos = (state: EngineStateSnapshot): EngineStateSnapshot => ({
  ...state,
  channels: state.channels.map((channel) => ({ ...channel, solo: false })),
  buses: state.buses.map((bus) => ({ ...bus, solo: false })),
});

async function restoreEngineState(label: string, error: unknown): Promise<void> {
  console.error(`${label} failed`, error);
  useCommandStatusStore
    .getState()
    .show(`${label}: ${describeCommandError(error)}`);
  try {
    const state = await fetchEngineState();
    useEngineStore.getState().setState(state);
  } catch (refreshError) {
    console.error("Could not refresh mixer controls", refreshError);
  }
}

function queueEngineWrite(
  key: string,
  label: string,
  write: () => Promise<void>,
): void {
  writeLatest(`engine:${key}`, write, (error) =>
    restoreEngineState(label, error),
  );
}

function runEngineWrite(label: string, write: () => Promise<void>): void {
  runWrite(`engine:${label}`, write, (error) => restoreEngineState(label, error));
}

export const useEngineStore = createWithEqualityFn<EngineStore>((setStore) => {
  // A recall owns the visible mixer as well as its command barrier. Ignore
  // gestures during that short window, but always allow authoritative reads.
  const set = (
    update: Partial<EngineStore> | ((store: EngineStore) => Partial<EngineStore>),
  ) => {
    if (!areWritesPaused()) setStore(update);
  };
  return {
    state: null,
    signal: null,
    setState: (state) => setStore({ state }),
    setSignal: (signal) => setStore({ signal }),
    setChannelGain: (index, gainDb) => {
      queueEngineWrite(`channel:${index}:gain`, "Channel fader", () =>
        apiSetChannelGainDb(index, gainDb),
      );
      set((store) =>
        store.state
          ? {
              state: updateLinkedChannel(store.state, index, { gain_db: gainDb }),
            }
          : {},
      );
    },
    setChannelInputGain: (index, gainDb) => {
      queueEngineWrite(`channel:${index}:input-gain`, "Input gain", () =>
        apiSetChannelInputGainDb(index, gainDb),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, { input_gain_db: gainDb }),
            }
          : {},
      );
    },
    setChannelSolo: (index, solo) => {
      runEngineWrite("Channel solo", () => apiSetChannelSolo(index, solo));
      set((store) =>
        store.state
          ? { state: updateLinkedChannel(store.state, index, { solo }) }
          : {},
      );
    },
    clearSolos: () => {
      runEngineWrite("Clear solos", apiClearSolos);
      set((store) => (store.state ? { state: clearAllSolos(store.state) } : {}));
    },
    setChannelMute: (index, muted) => {
      runEngineWrite("Channel mute", () => apiSetChannelMute(index, muted));
      set((store) =>
        store.state
          ? { state: updateLinkedChannel(store.state, index, { muted }) }
          : {},
      );
    },
    setChannelPan: (index, pan) => {
      queueEngineWrite(`channel:${index}:pan`, "Channel pan", () =>
        apiSetChannelPan(index, pan),
      );
      set((store) =>
        store.state ? { state: updateChannel(store.state, index, { pan }) } : {},
      );
    },
    setChannelPolarityInverted: (index, inverted) => {
      runEngineWrite("Channel polarity", () =>
        apiSetChannelPolarityInverted(index, inverted),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                polarity_inverted: inverted,
              }),
            }
          : {},
      );
    },
    setChannelEqBandEnabled: (index, bandIndex, enabled) => {
      runEngineWrite("EQ enable", () =>
        apiSetChannelEqBandEnabled(index, bandIndex, enabled),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannelEqBand(store.state, index, bandIndex, {
                enabled,
              }),
            }
          : {},
      );
    },
    setChannelEqBandType: (index, bandIndex, bandType) => {
      runEngineWrite("EQ band type", () =>
        apiSetChannelEqBandType(index, bandIndex, bandType),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannelEqBand(store.state, index, bandIndex, {
                band_type: bandType,
              }),
            }
          : {},
      );
    },
    setChannelEqBandFrequencyHz: (index, bandIndex, frequencyHz) => {
      queueEngineWrite(
        `channel:${index}:eq:${bandIndex}:frequency`,
        "EQ frequency",
        () => apiSetChannelEqBandFrequencyHz(index, bandIndex, frequencyHz),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannelEqBand(store.state, index, bandIndex, {
                frequency_hz: frequencyHz,
              }),
            }
          : {},
      );
    },
    setChannelEqBandGainDb: (index, bandIndex, gainDb) => {
      queueEngineWrite(
        `channel:${index}:eq:${bandIndex}:gain`,
        "EQ gain",
        () => apiSetChannelEqBandGainDb(index, bandIndex, gainDb),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannelEqBand(store.state, index, bandIndex, {
                gain_db: gainDb,
              }),
            }
          : {},
      );
    },
    setChannelEqBandQ: (index, bandIndex, q) => {
      queueEngineWrite(`channel:${index}:eq:${bandIndex}:q`, "EQ width", () =>
        apiSetChannelEqBandQ(index, bandIndex, q),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannelEqBand(store.state, index, bandIndex, { q }),
            }
          : {},
      );
    },
    setChannelCompressorEnabled: (index, enabled) => {
      runEngineWrite("Compressor enable", () =>
        apiSetChannelCompressorEnabled(index, enabled),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                compressor_enabled: enabled,
              }),
            }
          : {},
      );
    },
    setChannelCompressorThresholdDb: (index, thresholdDb) => {
      queueEngineWrite(`channel:${index}:compressor:threshold`, "Compressor threshold", () =>
        apiSetChannelCompressorThresholdDb(index, thresholdDb),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                compressor_threshold_db: thresholdDb,
              }),
            }
          : {},
      );
    },
    setChannelCompressorRatio: (index, ratio) => {
      queueEngineWrite(`channel:${index}:compressor:ratio`, "Compressor ratio", () =>
        apiSetChannelCompressorRatio(index, ratio),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                compressor_ratio: ratio,
              }),
            }
          : {},
      );
    },
    setChannelCompressorAttackMs: (index, attackMs) => {
      queueEngineWrite(`channel:${index}:compressor:attack`, "Compressor attack", () =>
        apiSetChannelCompressorAttackMs(index, attackMs),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                compressor_attack_ms: attackMs,
              }),
            }
          : {},
      );
    },
    setChannelCompressorReleaseMs: (index, releaseMs) => {
      queueEngineWrite(`channel:${index}:compressor:release`, "Compressor release", () =>
        apiSetChannelCompressorReleaseMs(index, releaseMs),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                compressor_release_ms: releaseMs,
              }),
            }
          : {},
      );
    },
    setChannelCompressorMakeupDb: (index, makeupDb) => {
      queueEngineWrite(`channel:${index}:compressor:makeup`, "Compressor makeup", () =>
        apiSetChannelCompressorMakeupDb(index, makeupDb),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                compressor_makeup_db: makeupDb,
              }),
            }
          : {},
      );
    },
    setChannelCompressorDetectorMode: (index, mode) => {
      runEngineWrite("Compressor detector", () =>
        apiSetChannelCompressorDetectorMode(index, mode),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                compressor_detector_mode: mode,
              }),
            }
          : {},
      );
    },
    setChannelCompressorKneeDb: (index, kneeDb) => {
      queueEngineWrite(`channel:${index}:compressor:knee`, "Compressor knee", () =>
        apiSetChannelCompressorKneeDb(index, kneeDb),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                compressor_knee_db: kneeDb,
              }),
            }
          : {},
      );
    },
    setChannelCompressorSidechainHpfHz: (index, frequencyHz) => {
      queueEngineWrite(
        `channel:${index}:compressor:sidechain`,
        "Compressor sidechain filter",
        () => apiSetChannelCompressorSidechainHpfHz(index, frequencyHz),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                compressor_sidechain_hpf_hz: frequencyHz,
              }),
            }
          : {},
      );
    },
    setChannelExpanderEnabled: (index, enabled) => {
      runEngineWrite("Gate enable", () =>
        apiSetChannelExpanderEnabled(index, enabled),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                expander_enabled: enabled,
              }),
            }
          : {},
      );
    },
    setChannelExpanderThresholdDb: (index, thresholdDb) => {
      queueEngineWrite(`channel:${index}:expander:threshold`, "Gate threshold", () =>
        apiSetChannelExpanderThresholdDb(index, thresholdDb),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                expander_threshold_db: thresholdDb,
              }),
            }
          : {},
      );
    },
    setChannelExpanderRatio: (index, ratio) => {
      queueEngineWrite(`channel:${index}:expander:ratio`, "Gate ratio", () =>
        apiSetChannelExpanderRatio(index, ratio),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                expander_ratio: ratio,
              }),
            }
          : {},
      );
    },
    setChannelExpanderAttackMs: (index, attackMs) => {
      queueEngineWrite(`channel:${index}:expander:attack`, "Gate attack", () =>
        apiSetChannelExpanderAttackMs(index, attackMs),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                expander_attack_ms: attackMs,
              }),
            }
          : {},
      );
    },
    setChannelExpanderHoldMs: (index, holdMs) => {
      queueEngineWrite(`channel:${index}:expander:hold`, "Gate hold", () =>
        apiSetChannelExpanderHoldMs(index, holdMs),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                expander_hold_ms: holdMs,
              }),
            }
          : {},
      );
    },
    setChannelExpanderReleaseMs: (index, releaseMs) => {
      queueEngineWrite(`channel:${index}:expander:release`, "Gate release", () =>
        apiSetChannelExpanderReleaseMs(index, releaseMs),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                expander_release_ms: releaseMs,
              }),
            }
          : {},
      );
    },
    setChannelExpanderRangeDb: (index, rangeDb) => {
      queueEngineWrite(`channel:${index}:expander:range`, "Gate range", () =>
        apiSetChannelExpanderRangeDb(index, rangeDb),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                expander_range_db: rangeDb,
              }),
            }
          : {},
      );
    },
    setChannelExpanderDetectorMode: (index, mode) => {
      runEngineWrite("Gate detector", () =>
        apiSetChannelExpanderDetectorMode(index, mode),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                expander_detector_mode: mode,
              }),
            }
          : {},
      );
    },
    setChannelExpanderSidechainHpfHz: (index, frequencyHz) => {
      queueEngineWrite(
        `channel:${index}:expander:sidechain`,
        "Gate sidechain filter",
        () => apiSetChannelExpanderSidechainHpfHz(index, frequencyHz),
      );
      set((store) =>
        store.state
          ? {
              state: updateChannel(store.state, index, {
                expander_sidechain_hpf_hz: frequencyHz,
              }),
            }
          : {},
      );
    },
    setMasterGain: (gainDb) => {
      queueEngineWrite("master:gain", "Master fader", () =>
        apiSetMasterGainDb(gainDb),
      );
      set((store) =>
        store.state ? { state: { ...store.state, master_gain_db: gainDb } } : {},
      );
    },
    setMasterMute: (muted) => {
      runEngineWrite("Master mute", () => apiSetMasterMute(muted));
      set((store) =>
        store.state ? { state: { ...store.state, master_muted: muted } } : {},
      );
    },
    setMasterLimiterThresholdDb: (thresholdDb) => {
      queueEngineWrite("master:limiter", "Limiter threshold", () =>
        apiSetMasterLimiterThresholdDb(thresholdDb),
      );
      set((store) =>
        store.state
          ? {
              state: {
                ...store.state,
                master_limiter_threshold_db: thresholdDb,
              },
            }
          : {},
      );
    },
    setSoloMode: (mode) => {
      queueEngineWrite("monitor:solo-mode", "Monitor solo mode", () =>
        apiSetSoloMode(mode),
      );
      set((store) =>
        store.state ? { state: { ...store.state, solo_mode: mode } } : {},
      );
    },
    setMonitorGain: (gainDb) => {
      queueEngineWrite("monitor:gain", "Monitor level", () =>
        apiSetMonitorGainDb(gainDb),
      );
      set((store) =>
        store.state
          ? { state: { ...store.state, monitor_gain_db: gainDb } }
          : {},
      );
    },
    setMonitorMute: (muted) => {
      queueEngineWrite("monitor:mute", "Monitor mute", () =>
        apiSetMonitorMute(muted),
      );
      set((store) =>
        store.state
          ? { state: { ...store.state, monitor_muted: muted } }
          : {},
      );
    },
    setBusGain: (index, gainDb) => {
      queueEngineWrite(`bus:${index}:gain`, "Bus fader", () =>
        apiSetBusGainDb(index, gainDb),
      );
      set((store) =>
        store.state
          ? { state: updateLinkedBus(store.state, index, { gain_db: gainDb }) }
          : {},
      );
    },
    setBusMute: (index, muted) => {
      runEngineWrite("Bus mute", () => apiSetBusMute(index, muted));
      set((store) =>
        store.state
          ? { state: updateLinkedBus(store.state, index, { muted }) }
          : {},
      );
    },
    setBusSolo: (index, solo) => {
      runEngineWrite("Bus solo", () => apiSetBusSolo(index, solo));
      set((store) =>
        store.state
          ? { state: updateLinkedBus(store.state, index, { solo }) }
          : {},
      );
    },
    setBusPan: (index, pan) => {
      queueEngineWrite(`bus:${index}:pan`, "Bus pan", () =>
        apiSetBusPan(index, pan),
      );
      set((store) =>
        store.state ? { state: updateBus(store.state, index, { pan }) } : {},
      );
    },
    setBusPolarityInverted: (index, inverted) => {
      runEngineWrite("Bus polarity", () =>
        apiSetBusPolarityInverted(index, inverted),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                polarity_inverted: inverted,
              }),
            }
          : {},
      );
    },
    setBusCompressorEnabled: (index, enabled) => {
      runEngineWrite("Compressor enable", () =>
        apiSetBusCompressorEnabled(index, enabled),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                compressor_enabled: enabled,
              }),
            }
          : {},
      );
    },
    setBusCompressorThresholdDb: (index, thresholdDb) => {
      queueEngineWrite(`bus:${index}:compressor:threshold`, "Compressor threshold", () =>
        apiSetBusCompressorThresholdDb(index, thresholdDb),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                compressor_threshold_db: thresholdDb,
              }),
            }
          : {},
      );
    },
    setBusCompressorRatio: (index, ratio) => {
      queueEngineWrite(`bus:${index}:compressor:ratio`, "Compressor ratio", () =>
        apiSetBusCompressorRatio(index, ratio),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                compressor_ratio: ratio,
              }),
            }
          : {},
      );
    },
    setBusCompressorAttackMs: (index, attackMs) => {
      queueEngineWrite(`bus:${index}:compressor:attack`, "Compressor attack", () =>
        apiSetBusCompressorAttackMs(index, attackMs),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                compressor_attack_ms: attackMs,
              }),
            }
          : {},
      );
    },
    setBusCompressorReleaseMs: (index, releaseMs) => {
      queueEngineWrite(`bus:${index}:compressor:release`, "Compressor release", () =>
        apiSetBusCompressorReleaseMs(index, releaseMs),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                compressor_release_ms: releaseMs,
              }),
            }
          : {},
      );
    },
    setBusCompressorMakeupDb: (index, makeupDb) => {
      queueEngineWrite(`bus:${index}:compressor:makeup`, "Compressor makeup", () =>
        apiSetBusCompressorMakeupDb(index, makeupDb),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                compressor_makeup_db: makeupDb,
              }),
            }
          : {},
      );
    },
    setBusCompressorDetectorMode: (index, mode) => {
      runEngineWrite("Compressor detector", () =>
        apiSetBusCompressorDetectorMode(index, mode),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                compressor_detector_mode: mode,
              }),
            }
          : {},
      );
    },
    setBusCompressorKneeDb: (index, kneeDb) => {
      queueEngineWrite(`bus:${index}:compressor:knee`, "Compressor knee", () =>
        apiSetBusCompressorKneeDb(index, kneeDb),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                compressor_knee_db: kneeDb,
              }),
            }
          : {},
      );
    },
    setBusCompressorSidechainHpfHz: (index, frequencyHz) => {
      queueEngineWrite(
        `bus:${index}:compressor:sidechain`,
        "Compressor sidechain filter",
        () => apiSetBusCompressorSidechainHpfHz(index, frequencyHz),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                compressor_sidechain_hpf_hz: frequencyHz,
              }),
            }
          : {},
      );
    },
    setBusExpanderEnabled: (index, enabled) => {
      runEngineWrite("Gate enable", () =>
        apiSetBusExpanderEnabled(index, enabled),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                expander_enabled: enabled,
              }),
            }
          : {},
      );
    },
    setBusExpanderThresholdDb: (index, thresholdDb) => {
      queueEngineWrite(`bus:${index}:expander:threshold`, "Gate threshold", () =>
        apiSetBusExpanderThresholdDb(index, thresholdDb),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                expander_threshold_db: thresholdDb,
              }),
            }
          : {},
      );
    },
    setBusExpanderRatio: (index, ratio) => {
      queueEngineWrite(`bus:${index}:expander:ratio`, "Gate ratio", () =>
        apiSetBusExpanderRatio(index, ratio),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                expander_ratio: ratio,
              }),
            }
          : {},
      );
    },
    setBusExpanderAttackMs: (index, attackMs) => {
      queueEngineWrite(`bus:${index}:expander:attack`, "Gate attack", () =>
        apiSetBusExpanderAttackMs(index, attackMs),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                expander_attack_ms: attackMs,
              }),
            }
          : {},
      );
    },
    setBusExpanderHoldMs: (index, holdMs) => {
      queueEngineWrite(`bus:${index}:expander:hold`, "Gate hold", () =>
        apiSetBusExpanderHoldMs(index, holdMs),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                expander_hold_ms: holdMs,
              }),
            }
          : {},
      );
    },
    setBusExpanderReleaseMs: (index, releaseMs) => {
      queueEngineWrite(`bus:${index}:expander:release`, "Gate release", () =>
        apiSetBusExpanderReleaseMs(index, releaseMs),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                expander_release_ms: releaseMs,
              }),
            }
          : {},
      );
    },
    setBusExpanderRangeDb: (index, rangeDb) => {
      queueEngineWrite(`bus:${index}:expander:range`, "Gate range", () =>
        apiSetBusExpanderRangeDb(index, rangeDb),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                expander_range_db: rangeDb,
              }),
            }
          : {},
      );
    },
    setBusExpanderDetectorMode: (index, mode) => {
      runEngineWrite("Gate detector", () =>
        apiSetBusExpanderDetectorMode(index, mode),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                expander_detector_mode: mode,
              }),
            }
          : {},
      );
    },
    setBusExpanderSidechainHpfHz: (index, frequencyHz) => {
      queueEngineWrite(
        `bus:${index}:expander:sidechain`,
        "Gate sidechain filter",
        () => apiSetBusExpanderSidechainHpfHz(index, frequencyHz),
      );
      set((store) =>
        store.state
          ? {
              state: updateBus(store.state, index, {
                expander_sidechain_hpf_hz: frequencyHz,
              }),
            }
          : {},
      );
    },
    setBusEqBandEnabled: (index, bandIndex, enabled) => {
      runEngineWrite("EQ enable", () =>
        apiSetBusEqBandEnabled(index, bandIndex, enabled),
      );
      set((store) =>
        store.state
          ? {
              state: updateBusEqBand(store.state, index, bandIndex, { enabled }),
            }
          : {},
      );
    },
    setBusEqBandType: (index, bandIndex, bandType) => {
      runEngineWrite("EQ band type", () =>
        apiSetBusEqBandType(index, bandIndex, bandType),
      );
      set((store) =>
        store.state
          ? {
              state: updateBusEqBand(store.state, index, bandIndex, {
                band_type: bandType,
              }),
            }
          : {},
      );
    },
    setBusEqBandFrequencyHz: (index, bandIndex, frequencyHz) => {
      queueEngineWrite(
        `bus:${index}:eq:${bandIndex}:frequency`,
        "EQ frequency",
        () => apiSetBusEqBandFrequencyHz(index, bandIndex, frequencyHz),
      );
      set((store) =>
        store.state
          ? {
              state: updateBusEqBand(store.state, index, bandIndex, {
                frequency_hz: frequencyHz,
              }),
            }
          : {},
      );
    },
    setBusEqBandGainDb: (index, bandIndex, gainDb) => {
      queueEngineWrite(`bus:${index}:eq:${bandIndex}:gain`, "EQ gain", () =>
        apiSetBusEqBandGainDb(index, bandIndex, gainDb),
      );
      set((store) =>
        store.state
          ? {
              state: updateBusEqBand(store.state, index, bandIndex, {
                gain_db: gainDb,
              }),
            }
          : {},
      );
    },
    setBusEqBandQ: (index, bandIndex, q) => {
      queueEngineWrite(`bus:${index}:eq:${bandIndex}:q`, "EQ width", () =>
        apiSetBusEqBandQ(index, bandIndex, q),
      );
      set((store) =>
        store.state
          ? {
              state: updateBusEqBand(store.state, index, bandIndex, { q }),
            }
          : {},
      );
    },
  };
});
