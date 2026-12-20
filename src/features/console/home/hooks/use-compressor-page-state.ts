import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useChannelSourceActive } from "@/features/routing/hooks/use-channel-source-active";
import { getProcessingReduction, getProcessingStrip } from "../processing-target";
import type { ProcessingTarget } from "../processing-target";

export type CompressorPageState = {
  enabled: boolean;
  thresholdDb: number;
  ratio: number;
  attackMs: number;
  releaseMs: number;
  kneeDb: number;
  makeupDb: number;
  reductionDb: number;
};

const areCompressorPageStatesEqual = (
  a: CompressorPageState | null | undefined,
  b: CompressorPageState | null | undefined,
) =>
  (a?.enabled ?? false) === (b?.enabled ?? false) &&
  (a?.thresholdDb ?? 0) === (b?.thresholdDb ?? 0) &&
  (a?.ratio ?? 1) === (b?.ratio ?? 1) &&
  (a?.attackMs ?? 0) === (b?.attackMs ?? 0) &&
  (a?.releaseMs ?? 0) === (b?.releaseMs ?? 0) &&
  (a?.kneeDb ?? 0) === (b?.kneeDb ?? 0) &&
  (a?.makeupDb ?? 0) === (b?.makeupDb ?? 0) &&
  (a?.reductionDb ?? 0) === (b?.reductionDb ?? 0);

export function useCompressorPageState(target: ProcessingTarget) {
  const active = useChannelSourceActive(target?.kind === "channel" ? target.index : null);
  return useEngineStore((store) => {
    const strip = getProcessingStrip(store.state, target);
    if (!strip) {
      return null;
    }

    return {
      enabled: strip.compressor_enabled,
      thresholdDb: strip.compressor_threshold_db,
      ratio: strip.compressor_ratio,
      attackMs: strip.compressor_attack_ms,
      releaseMs: strip.compressor_release_ms,
      kneeDb: strip.compressor_knee_db,
      makeupDb: strip.compressor_makeup_db,
      reductionDb: getProcessingReduction(store.signal, target, "compressor", active),
    };
  }, areCompressorPageStatesEqual);
}
