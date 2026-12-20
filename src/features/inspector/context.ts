import type { ConsoleHomeTab, ConsoleMode, ConsoleTab } from "../console/stores/console-store";
import type { SelectionTarget } from "../selection/stores/selection-store";

export type InspectorContext =
  | "effects"
  | "mix"
  | "input"
  | "eq"
  | "gate"
  | "dynamics"
  | "sends"
  | "monitor"
  | "mute-groups"
  | "recording";

export function getInspectorContext(
  tab: ConsoleTab,
  mode: ConsoleMode | null,
  homeTab: ConsoleHomeTab,
  target: SelectionTarget["kind"],
): InspectorContext {
  // Console modes cover the selected tab, so they take precedence here too.
  if (mode === "mute-groups") return "mute-groups";
  if (mode === "utility") return "recording";
  if (tab === "effects") return "effects";
  if (tab === "meters") return "mix";
  if (tab === "routing") return target === "channel" ? "input" : "mix";
  if (tab !== "home") return "monitor";
  if (target === "master") return "mix";
  if (homeTab === "config") return target === "channel" ? "input" : "mix";
  if (homeTab === "gate" || homeTab === "dynamics" || homeTab === "eq") {
    return homeTab;
  }
  if (homeTab === "sends") return "sends";
  return "mix";
}
