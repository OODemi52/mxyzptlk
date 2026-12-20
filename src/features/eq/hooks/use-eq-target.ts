import { useMemo } from "react";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import type { EqTarget } from "../types";

export function useEqTarget(): EqTarget | null {
  const target = useSelectionStore((s) => s.selectedTarget);
  const bands = useEngineStore((s) =>
    target.kind === "master"
      ? null
      : (target.kind === "channel" ? s.state?.channels : s.state?.buses)?.[target.index]?.eq_bands,
  );
  return useMemo(
    () => (target.kind === "master" || !bands ? null : { ...target, bands }),
    [target, bands],
  );
}
