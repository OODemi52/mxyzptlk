import type { ConsoleHomeTab } from "../stores/console-store";
import type { SelectionTarget } from "@/features/selection/stores/selection-store";

export function isHomeTabSupported(tab: ConsoleHomeTab, kind: SelectionTarget["kind"]) {
  if (kind === "master") return tab === "home" || tab === "main";
  if (kind === "bus") return tab !== "config";
  return true;
}

export function getSupportedHomeTab(tab: ConsoleHomeTab, kind: SelectionTarget["kind"]): ConsoleHomeTab {
  return isHomeTabSupported(tab, kind) ? tab : kind === "master" ? "main" : "home";
}
