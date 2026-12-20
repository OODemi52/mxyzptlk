import type { EffectKind } from "@/features/engine/types";
import { create } from "zustand";

export type ConsoleTab = "home" | "meters" | "routing" | "setup" | "library" | "effects";

export type ConsoleMode = "mute-groups" | "utility";

export type ConsoleHomeTab = "home" | "config" | "gate" | "dynamics" | "eq" | "sends" | "main";

export type ConsoleSetupTab = "input" | "output" | "engine" | "labels";
export type ConsoleLibraryTab = "profiles" | "recordings";

type ConsoleStore = {
  activeTab: ConsoleTab;
  activeEffect: EffectKind;
  sendPeerIndex: number;
  setSendPeerIndex: (index: number) => void;
  activeMode: ConsoleMode | null;
  activeHomeTab: ConsoleHomeTab;
  activeSetupTab: ConsoleSetupTab;
  activeLibraryTab: ConsoleLibraryTab;
  setActiveTab: (tab: ConsoleTab) => void;
  toggleMode: (mode: ConsoleMode) => void;
  setActiveHomeTab: (tab: ConsoleHomeTab) => void;
  setActiveSetupTab: (tab: ConsoleSetupTab) => void;
  setActiveLibraryTab: (tab: ConsoleLibraryTab) => void;
};

export const useConsoleStore = create<ConsoleStore>((set) => ({
  activeTab: "home",
  activeEffect: "reverb",
  activeMode: null,
  sendPeerIndex: 0,
  setSendPeerIndex: (sendPeerIndex) => set({ sendPeerIndex }),
  activeHomeTab: "home",
  activeSetupTab: "input",
  activeLibraryTab: "profiles",
  setActiveTab: (activeTab) => set({ activeTab, activeMode: null }),
  toggleMode: (mode) =>
    set((state) => ({ activeMode: state.activeMode === mode ? null : mode })),
  setActiveHomeTab: (activeHomeTab) => set({ activeHomeTab }),
  setActiveSetupTab: (activeSetupTab) => set({ activeSetupTab }),
  setActiveLibraryTab: (activeLibraryTab) => set({ activeLibraryTab }),
}));
