import { create } from "zustand";
import { persist } from "zustand/middleware";

type RecordingStore = {
  name: string;
  folder: string | null;
  setName: (name: string) => void;
  setFolder: (folder: string | null) => void;
};

// Only UI preferences live here. Recording state always comes from Rust so a
// WebView reload cannot make an ongoing recording look stopped.
export const useRecordingStore = create<RecordingStore>()(
  persist(
    (set) => ({
      name: "Service",
      folder: null,
      setName: (name) => set({ name }),
      setFolder: (folder) => set({ folder }),
    }),
    {
      name: "mxyzptlk-recording",
      version: 1,
      partialize: ({ name, folder }) => ({ name, folder }),
    },
  ),
);
