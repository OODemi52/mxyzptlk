import { create } from "zustand";
import type { Topic } from "./topics";

const key = "mxyzptlk-control-tips";
function restore() {
  try {
    return localStorage.getItem(key) === "on";
  } catch {
    return false;
  }
}

type HelpState = {
  enabled: boolean;
  active: { anchor: HTMLElement; topic: Topic } | null;
  setEnabled: (enabled: boolean) => void;
  show: (anchor: HTMLElement, topic: Topic) => void;
  hide: () => void;
};
export const useHelpStore = create<HelpState>((set, get) => ({
  enabled: restore(),
  active: null,
  setEnabled: (enabled) => {
    try {
      localStorage.setItem(key, enabled ? "on" : "off");
    } catch {
      /* A preference can remain session-only if WebKit storage is unavailable. */
    }
    set({ enabled, active: null });
  },
  show: (anchor, topic) => set({ active: { anchor, topic } }),
  hide: () => {
    if (get().active) set({ active: null });
  },
}));
