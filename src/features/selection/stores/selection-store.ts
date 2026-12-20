import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SelectionTarget =
  { kind: "master" } | { kind: "channel"; index: number } | { kind: "bus"; index: number };

// State saved by another build (or left half-written) must never replace
// an action or point the inspector at an invalid strip.
function restoreSelection(saved: unknown): SelectionTarget {
  if (saved && typeof saved === "object" && "selectedTarget" in saved) {
    const target = saved.selectedTarget;
    if (target && typeof target === "object" && "kind" in target && "index" in target) {
      const { kind, index } = target;
      if (
        (kind === "channel" || kind === "bus") &&
        typeof index === "number" &&
        Number.isInteger(index) &&
        index >= 0 &&
        index < (kind === "channel" ? 32 : 16)
      ) {
        return { kind, index };
      }
    }
  }
  return { kind: "master" };
}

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
          const legacyIndex = (persistedState as { selectedChannelIndex?: number | null })
            .selectedChannelIndex;
          if (typeof legacyIndex === "number" && Number.isFinite(legacyIndex)) {
            return { selectedTarget: { kind: "channel", index: legacyIndex } };
          }
          return { selectedTarget: { kind: "master" } };
        }
        return persistedState as { selectedTarget: SelectionTarget };
      },
      merge: (saved, current) => ({ ...current, selectedTarget: restoreSelection(saved) }),
      partialize: (state) => ({
        selectedTarget: state.selectedTarget,
      }),
    },
  ),
);
