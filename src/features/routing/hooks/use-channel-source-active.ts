import { useEngineStore } from "@/features/engine/stores/engine-store";
import { useRoutingStore } from "../stores/routing-store";
import { isChannelSourceActive } from "../source-patching";

export function useChannelSourceActive(channelIndex: number | null): boolean {
  const source = useRoutingStore((store) =>
    channelIndex === null
      ? null
      : (store.snapshot?.channel_sources[channelIndex] ?? null),
  );

  return useEngineStore((store) =>
    isChannelSourceActive(source, store.signal?.input),
  );
}
