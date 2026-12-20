import { create } from "zustand";
import { setMixSyncRequired } from "@/services/latest-write";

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

/** The write queue must finish before recovery reads the entire mix. Never
 * await that recovery here, since this callback is part of the queue itself. */
export function reportMixWriteFailure(label: string, error: unknown): void {
  useCommandStatusStore.getState().show(`${label} · ${describeCommandError(error)}`);
  setMixSyncRequired(true);
}
