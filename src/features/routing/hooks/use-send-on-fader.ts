import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";

export function useSendOnFader() {
  const target = useSelectionStore((s) => s.selectedTarget);
  const requestedActive = useRoutingStore((s) => s.sendsOnFaderActive);
  // Do not subscribe every fader and mute button to the full routing matrix.
  const targetBus = useRoutingStore(({ snapshot }) =>
    target.kind === "bus" ? (snapshot?.buses[target.index] ?? null) : null,
  );
  const hasChannel = useRoutingStore(
    ({ snapshot }) => target.kind === "channel" && !!snapshot?.channel_routes[target.index],
  );
  const canActivate = !!targetBus || hasChannel;
  return {
    requestedActive,
    active: requestedActive && canActivate,
    canActivate,
    mode:
      target.kind === "channel" ? "channel-source" : target.kind === "bus" ? "bus-target" : null,
    targetBus,
    targetBusIndex: target.kind === "bus" && targetBus ? target.index : null,
    targetChannelIndex: target.kind === "channel" && hasChannel ? target.index : null,
  } as const;
}
