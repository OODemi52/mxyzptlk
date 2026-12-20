import { getFixedPairLabel } from "@/features/linking/pairs";
import { useLinkingStore } from "@/features/linking/stores/linking-store";
import {
  getChannelDisplayColor,
  getChannelDisplayIcon,
  getChannelDisplayName,
} from "@/features/routing/strip-identity";
import { useRoutingStore } from "@/features/routing/stores/routing-store";

import { StripScribbleLabel } from "../../fader/components/strip-scribble-label";

export function ChannelStripLabel({
  index,
  isDisabled,
}: {
  index: number;
  isDisabled: boolean;
}) {
  const route = useRoutingStore(
    (store) => store.snapshot?.channel_routes[index],
  );
  const channelCount = useLinkingStore(
    (store) => store.snapshot?.channels.length ?? 0,
  );
  const linked = useLinkingStore(
    (store) => store.snapshot?.channels[index] ?? false,
  );
  const pairLabel = getFixedPairLabel(index, channelCount);

  return (
    <div className="pointer-events-none">
      <StripScribbleLabel
        name={getChannelDisplayName(route, index)}
        color={getChannelDisplayColor(route)}
        icon={getChannelDisplayIcon(route)}
        isDisabled={isDisabled}
        pairLabel={linked ? pairLabel : null}
      />
    </div>
  );
}
