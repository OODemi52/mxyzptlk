import type { MeterView } from "@/features/meter/types/meter";
import type { SelectionTarget } from "@/features/selection/stores/selection-store";
import type {
  ConsoleHomeTab,
  ConsoleMeterTab,
  ConsoleMode,
  ConsoleRoutingTab,
  ConsoleTab,
} from "../stores/console-store";

type Screen = {
  activeTab: ConsoleTab;
  activeMode: ConsoleMode | null;
  activeHomeTab: ConsoleHomeTab;
  activeMeterTab: ConsoleMeterTab;
  activeRoutingTab: ConsoleRoutingTab;
  rackVisible: boolean;
};

export function meterView(screen: Screen, selection?: SelectionTarget): MeterView {
  if (screen.activeMode) return "off";
  if (
    screen.activeTab === "home" &&
    screen.activeHomeTab === "config" &&
    selection?.kind === "channel"
  )
    return "io";
  if (screen.activeTab === "effects" && screen.rackVisible) return "fx";
  if (screen.activeTab === "routing" && screen.activeRoutingTab !== "taps") return "io";
  if (screen.activeTab === "meters") {
    if (screen.activeMeterTab === "io") return "io";
    if (screen.activeMeterTab === "fx") return "fx";
  }
  return "off";
}

export function analyzerTarget(
  screen: Screen,
  selection: SelectionTarget,
  eqAnalyzer: boolean,
): SelectionTarget | null {
  if (screen.activeMode) return null;
  if (screen.activeTab === "meters" && screen.activeMeterTab === "rta") return selection;
  if (
    screen.activeTab === "home" &&
    screen.activeHomeTab === "eq" &&
    selection.kind !== "master" &&
    eqAnalyzer
  )
    return selection;
  return null;
}
