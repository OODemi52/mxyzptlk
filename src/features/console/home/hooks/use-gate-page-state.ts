import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useChannelSourceActive } from "@/features/routing/hooks/use-channel-source-active";
import { getProcessingReduction, getProcessingStrip } from "../processing-target";
import type { ProcessingTarget } from "../processing-target";

export type GatePageState = {
  enabled: boolean;
  thresholdDb: number;
  ratio: number;
  attackMs: number;
  holdMs: number;
  releaseMs: number;
  rangeDb: number;
  reductionDb: number;
};

const areGatePageStatesEqual = (
  a: GatePageState | null | undefined,
  b: GatePageState | null | undefined,
) =>
  (a?.enabled ?? false) === (b?.enabled ?? false) &&
  (a?.thresholdDb ?? 0) === (b?.thresholdDb ?? 0) &&
  (a?.ratio ?? 1) === (b?.ratio ?? 1) &&
  (a?.attackMs ?? 0) === (b?.attackMs ?? 0) &&
  (a?.holdMs ?? 0) === (b?.holdMs ?? 0) &&
  (a?.releaseMs ?? 0) === (b?.releaseMs ?? 0) &&
  (a?.rangeDb ?? 0) === (b?.rangeDb ?? 0) &&
  (a?.reductionDb ?? 0) === (b?.reductionDb ?? 0);

export function useGatePageState(target: ProcessingTarget) {
  const active = useChannelSourceActive(target?.kind === "channel" ? target.index : null);
  return useEngineStore((store) => {
    const strip = getProcessingStrip(store.state, target);
    if (!strip) {
      return null;
    }

    return {
      enabled: strip.expander_enabled,
      thresholdDb: strip.expander_threshold_db,
      ratio: strip.expander_ratio,
      attackMs: strip.expander_attack_ms,
      holdMs: strip.expander_hold_ms,
      releaseMs: strip.expander_release_ms,
      rangeDb: strip.expander_range_db,
      reductionDb: getProcessingReduction(store.signal, target, "expander", active),
    };
  }, areGatePageStatesEqual);
}
