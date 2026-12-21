import { create } from "zustand";
import type { Topic } from "./topics";

type HelpState = {
  active: { anchor: HTMLElement; topic: Topic } | null;
  show: (anchor: HTMLElement, topic: Topic) => void;
  hide: () => void;
};
export const useHelpStore = create<HelpState>((set, get) => ({
  active: null,
  show: (anchor, topic) => set({ active: { anchor, topic } }),
  hide: () => {
    if (get().active) set({ active: null });
  },
}));
