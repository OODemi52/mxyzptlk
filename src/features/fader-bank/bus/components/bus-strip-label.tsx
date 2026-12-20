import { getFixedPairLabel } from "@/features/linking/pairs";
import { useLinkingStore } from "@/features/linking/stores/linking-store";
import {
  getBusDisplayColor,
  getBusDisplayIcon,
  getBusDisplayName,
} from "@/features/routing/strip-identity";
import { useRoutingStore } from "@/features/routing/stores/routing-store";

import { StripScribbleLabel } from "../../fader/components/strip-scribble-label";

export function BusStripLabel({ index }: { index: number }) {
  const bus = useRoutingStore((store) => store.snapshot?.buses[index]);
  const busCount = useLinkingStore(
    (store) => store.snapshot?.buses.length ?? 0,
  );
  const linked = useLinkingStore(
    (store) => store.snapshot?.buses[index] ?? false,
  );
  const pairLabel = getFixedPairLabel(index, busCount);

  return (
    <StripScribbleLabel
      name={getBusDisplayName(bus, index)}
      color={getBusDisplayColor(bus)}
      icon={getBusDisplayIcon(bus)}
      pairLabel={linked ? pairLabel : null}
    />
  );
}
