import type { EffectKind } from "@/features/engine/types";
import { create } from "zustand";

export type ConsoleTab = "home" | "meters" | "routing" | "setup" | "library" | "effects";

export type ConsoleMode = "mute-groups" | "utility";

export type ConsoleHomeTab = "home" | "config" | "gate" | "dynamics" | "eq" | "sends" | "main";

export type ConsoleSetupTab = "input" | "output" | "engine" | "labels";
export type ConsoleMeterTab = "channels" | "buses" | "fx" | "io" | "rta";
export type ConsoleRoutingTab = "inputs" | "taps" | "outputs";
export type ConsoleLibraryTab = "profiles" | "recordings" | "presets";

type ConsoleStore = {
  activeTab: ConsoleTab;
  activeEffect: EffectKind;
  rackVisible: boolean;
  sendPeerIndex: number;
  setSendPeerIndex: (index: number) => void;
  activeMode: ConsoleMode | null;
  activeHomeTab: ConsoleHomeTab;
  activeMeterTab: ConsoleMeterTab;
  activeRoutingTab: ConsoleRoutingTab;
  activeSetupTab: ConsoleSetupTab;
  activeLibraryTab: ConsoleLibraryTab;
  setActiveTab: (tab: ConsoleTab) => void;
  toggleMode: (mode: ConsoleMode) => void;
  setActiveHomeTab: (tab: ConsoleHomeTab) => void;
  setActiveMeterTab: (tab: ConsoleMeterTab) => void;
  setActiveRoutingTab: (tab: ConsoleRoutingTab) => void;
  setActiveSetupTab: (tab: ConsoleSetupTab) => void;
  setActiveLibraryTab: (tab: ConsoleLibraryTab) => void;
};

export const useConsoleStore = create<ConsoleStore>((set) => ({
  activeTab: "home",
  activeEffect: "reverb",
  rackVisible: true,
  activeMode: null,
  sendPeerIndex: 0,
  setSendPeerIndex: (sendPeerIndex) => set({ sendPeerIndex }),
  activeHomeTab: "home",
  activeMeterTab: "channels",
  activeRoutingTab: "inputs",
  activeSetupTab: "input",
  activeLibraryTab: "profiles",
  setActiveTab: (activeTab) =>
    set(
      activeTab === "home"
        ? { activeTab, activeMode: null, activeHomeTab: "home" }
        : { activeTab, activeMode: null },
    ),
  toggleMode: (mode) => set((state) => ({ activeMode: state.activeMode === mode ? null : mode })),
  setActiveHomeTab: (activeHomeTab) => set({ activeHomeTab }),
  setActiveMeterTab: (activeMeterTab) => set({ activeMeterTab }),
  setActiveRoutingTab: (activeRoutingTab) => set({ activeRoutingTab }),
  setActiveSetupTab: (activeSetupTab) => set({ activeSetupTab }),
  setActiveLibraryTab: (activeLibraryTab) => set({ activeLibraryTab }),
}));
