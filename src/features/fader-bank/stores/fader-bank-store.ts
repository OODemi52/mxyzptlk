import { create } from "zustand";
import { persist } from "zustand/middleware";

type FaderBankStore = {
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
      partialize: (state) => ({
        bankLayer: state.bankLayer,
      }),
    },
  ),
);
