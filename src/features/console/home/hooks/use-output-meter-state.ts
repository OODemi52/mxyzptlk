import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useChannelSourceActive } from "@/features/routing/hooks/use-channel-source-active";
import { getOutputMeter } from "../processing-target";
import type { ProcessingTarget } from "../processing-target";

export type OutputMeterState = {
  active: boolean;
  muted: boolean;
  gainDb: number;
  peak: number;
  rms: number;
};

const areOutputMeterStatesEqual = (
  a: OutputMeterState | null | undefined,
  b: OutputMeterState | null | undefined,
) =>
  (a?.active ?? false) === (b?.active ?? false) &&
  (a?.muted ?? false) === (b?.muted ?? false) &&
  (a?.gainDb ?? 0) === (b?.gainDb ?? 0) &&
  (a?.peak ?? 0) === (b?.peak ?? 0) &&
  (a?.rms ?? 0) === (b?.rms ?? 0);

export function useOutputMeterState(target: ProcessingTarget) {
  const active = useChannelSourceActive(target?.kind === "channel" ? target.index : null);
  return useEngineStore(
    (store) => getOutputMeter(store.state, store.signal, target, active),
    areOutputMeterStatesEqual,
  );
}
