import { useChannelSourceActive } from "@/features/routing/hooks/use-channel-source-active";
import { FaderMeter } from "../../fader/components/fader-meter";

export function ChannelStripMeter({ index }: { index: number }) {
  const active = useChannelSourceActive(index);
  return <FaderMeter group="channels" index={index} active={active} />;
}
