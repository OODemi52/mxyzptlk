import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SelectionTarget =
  | { kind: "master" }
  | { kind: "channel"; index: number }
  | { kind: "bus"; index: number };

type SelectionStore = {
  selectedTarget: SelectionTarget;
  setSelectedTarget: (target: SelectionTarget) => void;
};

export const useSelectionStore = create<SelectionStore>()(
  persist(
    (set) => ({
      selectedTarget: { kind: "master" },
      setSelectedTarget: (selectedTarget) => set({ selectedTarget }),
    }),
    {
      name: "mxyzptlk-selection",
      version: 1,
      migrate: (persistedState, version) => {
        if (!persistedState || typeof persistedState !== "object") {
          return { selectedTarget: { kind: "master" } };
        }
        if (version === 0 && "selectedChannelIndex" in persistedState) {
          const legacyIndex = (
            persistedState as { selectedChannelIndex?: number | null }
          ).selectedChannelIndex;
          if (typeof legacyIndex === "number" && Number.isFinite(legacyIndex)) {
            return { selectedTarget: { kind: "channel", index: legacyIndex } };
          }
          return { selectedTarget: { kind: "master" } };
        }
        return persistedState as { selectedTarget: SelectionTarget };
      },
      partialize: (state) => ({
        selectedTarget: state.selectedTarget,
      }),
    },
  ),
);
