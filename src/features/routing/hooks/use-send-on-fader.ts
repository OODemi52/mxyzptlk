import { useMemo } from "react";

import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";

type SendOnFaderMode = "bus-target" | "channel-source" | null;

export function useSendOnFader() {
  const snapshot = useRoutingStore((store) => store.snapshot);
  const sendsOnFaderRequested = useRoutingStore(
    (store) => store.sendsOnFaderActive,
  );
  const selectedTarget = useSelectionStore((store) => store.selectedTarget);

  return useMemo(() => {
    const buses = snapshot?.buses ?? [];
    const channelRoutes = snapshot?.channel_routes ?? [];

    if (selectedTarget.kind === "bus") {
      const targetBus =
        selectedTarget.index >= 0 && selectedTarget.index < buses.length
          ? buses[selectedTarget.index]
          : null;

      return {
        requestedActive: sendsOnFaderRequested,
        active: sendsOnFaderRequested && targetBus !== null,
        canActivate: targetBus !== null,
        mode: "bus-target" as SendOnFaderMode,
        targetBusIndex: targetBus ? selectedTarget.index : null,
        targetBus,
        targetChannelIndex: null as number | null,
      };
    }

    if (selectedTarget.kind === "channel") {
      const hasChannelRoute =
        selectedTarget.index >= 0 &&
        selectedTarget.index < channelRoutes.length;

      return {
        requestedActive: sendsOnFaderRequested,
        active: sendsOnFaderRequested && hasChannelRoute,
        canActivate: hasChannelRoute,
        mode: "channel-source" as SendOnFaderMode,
        targetBusIndex: null as number | null,
        targetBus: null as (typeof buses)[number] | null,
        targetChannelIndex: hasChannelRoute ? selectedTarget.index : null,
      };
    }

    return {
      requestedActive: sendsOnFaderRequested,
      active: false,
      canActivate: false,
      mode: null as SendOnFaderMode,
      targetBusIndex: null as number | null,
      targetBus: null as (typeof buses)[number] | null,
      targetChannelIndex: null as number | null,
    };
  }, [selectedTarget, sendsOnFaderRequested, snapshot]);
}
