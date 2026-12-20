import { create } from "zustand";
import type { EffectKind } from "@/features/engine/types";
import { parsePresets, sameName, type Preset, type SavedPreset, type Scope } from "./model";

const key = "mxyzptlk-presets-v1";
type Library = {
  entries: SavedPreset[];
  warning: string;
  clipboard: Preset | null;
  tab: "strip" | EffectKind | "inputs";
  scope: Scope;
};

function restore() {
  try {
    return { entries: parsePresets(localStorage.getItem(key)), warning: "" };
  } catch {
    return {
      entries: [],
      warning: "Can’t read local presets. Saving is paused to protect the original collection.",
    };
  }
}

export const usePresets = create<Library>(() => ({
  ...restore(),
  clipboard: null,
  tab: "strip",
  scope: "all",
}));

export function updatePresets(next: SavedPreset[]) {
  try {
    const { entries, warning } = usePresets.getState();
    const value = JSON.stringify(next);
    if (
      warning ||
      JSON.stringify(entries) !== JSON.stringify(parsePresets(localStorage.getItem(key)))
    ) {
      usePresets.setState(restore());
      return "The collection changed. Reopen it and review the presets.";
    }
    parsePresets(value);
    localStorage.setItem(key, value);
    usePresets.setState({ entries: next });
    return "";
  } catch {
    return "Couldn’t write presets to this Mac. Your previous presets are still in place.";
  }
}

export function savePreset(preset: Preset) {
  const { entries } = usePresets.getState();
  if (entries.some((entry) => sameName(entry.name, preset.name)))
    return "Choose a different name. This preset already exists.";
  return updatePresets([{ ...preset, savedAt: Date.now() }, ...entries]);
}
