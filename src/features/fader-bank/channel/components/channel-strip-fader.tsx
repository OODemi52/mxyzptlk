import { getFixedPairLabel } from "@/features/linking/pairs";
import { useLinkingStore } from "@/features/linking/stores/linking-store";
import { FaderGainSlider } from "../../fader/components/fader-gain-slider";
import { SendGainSlider } from "../../fader/components/send-gain-slider";
import { useEngineStore } from "../../../engine/stores/engine-store";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSendOnFader } from "@/features/routing/hooks/use-send-on-fader";

type ChannelStripFaderProps = {
  index: number;
  minValue: number;
  maxValue: number;
  isDisabled: boolean;
};

export function ChannelStripFader({
  index,
  minValue,
  maxValue,
  isDisabled,
}: ChannelStripFaderProps) {
  const { active, mode, targetBusIndex, targetBus } = useSendOnFader();
  const linked = useLinkingStore((store) => {
    const links = store.snapshot?.channels;
    return links?.[index] ? getFixedPairLabel(index, links.length) : null;
  });
  const gainDb = useEngineStore((store) => store.state?.channels[index]?.gain_db ?? 0);
  const setChannelGain = useEngineStore((store) => store.setChannelGain);
  const sendLevel = useRoutingStore((store) =>
    active && mode === "bus-target" && targetBusIndex !== null
      ? (store.snapshot?.channel_routes[index]?.sends[targetBusIndex]?.level ?? 0)
      : 0,
  );
  const setSendLevel = useRoutingStore((store) => store.setSendLevel);

  if (active && mode === "bus-target" && targetBusIndex !== null) {
    return (
      <SendGainSlider
        channel={index}
        bus={targetBusIndex}
        ariaLabel={`Channel ${index + 1} send to bus ${targetBusIndex + 1}`}
        value={sendLevel}
        maxGain={targetBus?.max_send_gain ?? 1}
        isDisabled={isDisabled}
        onChange={(value) => setSendLevel(index, targetBusIndex, value)}
      />
    );
  }

  return (
    <FaderGainSlider
      linked={linked}
      ariaLabel={`Channel ${index + 1} fader`}
      minValue={minValue}
      maxValue={maxValue}
      value={gainDb}
      isDisabled={isDisabled}
      onChange={(value) => setChannelGain(index, value)}
    />
  );
}
