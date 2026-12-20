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
      merge: (saved, current) => {
        if (!saved || typeof saved !== "object") return current;
        return {
          ...current,
          name: "name" in saved && typeof saved.name === "string" ? saved.name : current.name,
          folder:
            "folder" in saved && typeof saved.folder === "string" ? saved.folder : current.folder,
        };
      },
      partialize: ({ name, folder }) => ({ name, folder }),
    },
  ),
);
