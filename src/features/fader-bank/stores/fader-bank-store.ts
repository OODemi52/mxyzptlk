import { create } from "zustand";
import { persist } from "zustand/middleware";

function bankPage(index: unknown) {
  return typeof index === "number" && Number.isSafeInteger(index) && index >= 0 ? index : 0;
}

type FaderBankStore = {
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
  channelBankIndex: number;
  setChannelBankIndex: (index: number) => void;
  busBankIndex: number;
  setBusBankIndex: (index: number) => void;
  bankLayer: "channel" | "bus";
  setBankLayer: (layer: "channel" | "bus") => void;
};

export const useFaderBankStore = create<FaderBankStore>()(
  persist(
    (set) => ({
      expanded: false,
      setExpanded: (expanded) => set({ expanded }),
      channelBankIndex: 0,
      setChannelBankIndex: (channelBankIndex) => set({ channelBankIndex }),
      busBankIndex: 0,
      setBusBankIndex: (busBankIndex) => set({ busBankIndex }),
      bankLayer: "channel",
      setBankLayer: (bankLayer) => set({ bankLayer }),
    }),
    {
      name: "mxyzptlk-fader-bank",
      version: 1,
      merge: (saved, current) => {
        if (!saved || typeof saved !== "object") return current;
        return {
          ...current,
          bankLayer: "bankLayer" in saved && saved.bankLayer === "bus" ? "bus" : "channel",
          channelBankIndex: bankPage("channelBankIndex" in saved && saved.channelBankIndex),
          busBankIndex: bankPage("busBankIndex" in saved && saved.busBankIndex),
        };
      },
      partialize: (state) => ({
        bankLayer: state.bankLayer,
        channelBankIndex: state.channelBankIndex,
        busBankIndex: state.busBankIndex,
      }),
    },
  ),
);
