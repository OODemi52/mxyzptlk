import {
  useSelectionStore,
  type SelectionTarget,
} from "@/features/selection/stores/selection-store";
import { useConsoleStore } from "./stores/console-store";

export function openAnalyzer(target: SelectionTarget) {
  useSelectionStore.getState().setSelectedTarget(target);
  const console = useConsoleStore.getState();
  console.setActiveMeterTab("rta");
  console.setActiveTab("meters");
}

export function openInputPatch(channelIndex: number) {
  useSelectionStore.getState().setSelectedTarget({ kind: "channel", index: channelIndex });
  const console = useConsoleStore.getState();
  console.setActiveRoutingTab("inputs");
  console.setActiveTab("routing");
}
