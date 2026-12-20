import { create } from "zustand";

import type { LinkingSnapshot } from "@/features/routing/types";

type LinkingStore = {
  snapshot: LinkingSnapshot | null;
  setSnapshot: (snapshot: LinkingSnapshot) => void;
};

// A link changes both strips and their routes. LinkPreview commits the whole
// change through runMixTransaction, then all four snapshots arrive together.
export const useLinkingStore = create<LinkingStore>((set) => ({
  snapshot: null,
  setSnapshot: (snapshot) => set({ snapshot }),
}));
