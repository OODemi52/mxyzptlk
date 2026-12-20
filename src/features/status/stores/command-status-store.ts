import { create } from "zustand";

type CommandStatusStore = {
  message: string | null;
  show: (message: string) => void;
  dismiss: () => void;
};

export const useCommandStatusStore = create<CommandStatusStore>((set) => ({
  message: null,
  show: (message) => set({ message }),
  dismiss: () => set({ message: null }),
}));

export function describeCommandError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return typeof error === "string" ? error : "The audio engine rejected the change.";
}
