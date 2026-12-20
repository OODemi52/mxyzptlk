import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useChannelSourceActive } from "@/features/routing/hooks/use-channel-source-active";
import { getProcessingMeter } from "../processing-target";
import type { ProcessingTarget } from "../processing-target";

export function useProcessingMeter(target: ProcessingTarget) {
  const channelActive = useChannelSourceActive(target?.kind === "channel" ? target.index : null);
  return useEngineStore(
    (store) => getProcessingMeter(store.state, store.signal, target, channelActive),
    (left, right) => left.active === right.active && left.muted === right.muted
      && left.peak === right.peak && left.rms === right.rms && left.label === right.label,
  );
}
