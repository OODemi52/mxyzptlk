import { create } from "zustand";

import { STRIP_COLOR_ORDER } from "@/features/routing/strip-colors";
import { STRIP_ICON_ORDER } from "@/features/routing/strip-icon-catalog";
import type { StripColor, StripIcon, StripLabel } from "@/features/routing/types";
import { recentChoices } from "./strip-labels";

type Choices = { colors: StripColor[]; icons: StripIcon[] };
const key = "mxyzptlk-recent-labels";

function loadChoices(): Choices {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
    return {
      colors: recentChoices(STRIP_COLOR_ORDER, saved.colors),
      icons: recentChoices(STRIP_ICON_ORDER, saved.icons),
    };
  } catch {
    return { colors: [], icons: [] };
  }
}

export const useRecentLabels = create<
  Choices & {
    remember: (changes: Partial<StripLabel>) => void;
  }
>((set, get) => ({
  ...loadChoices(),
  remember(changes) {
    if (!changes.color && (!changes.icon || changes.icon === "None")) return;
    const choices = {
      colors: recentChoices(STRIP_COLOR_ORDER, get().colors, changes.color),
      icons: recentChoices(STRIP_ICON_ORDER, get().icons, changes.icon),
    };
    set(choices);
    try {
      localStorage.setItem(key, JSON.stringify(choices));
    } catch {
      // The last four swatches and icons still work during this session.
    }
  },
}));
