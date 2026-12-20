import { create } from "zustand";

type EqUiStore = {
  analyzer: boolean;
  toggleAnalyzer: () => void;
  selectedBandIndex: number;
  setSelectedBandIndex: (index: number) => void;
};

export const useEqUiStore = create<EqUiStore>((set) => ({
  analyzer: true,
  toggleAnalyzer: () => set((s) => ({ analyzer: !s.analyzer })),
  selectedBandIndex: 1,
  setSelectedBandIndex: (selectedBandIndex) => set({ selectedBandIndex }),
}));
