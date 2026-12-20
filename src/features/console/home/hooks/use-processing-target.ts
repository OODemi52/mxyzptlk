import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { getProcessingTarget } from "../processing-target";

export function useProcessingTarget() {
  return useSelectionStore((store) => getProcessingTarget(store.selectedTarget));
}
