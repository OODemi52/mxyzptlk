import { FaderGainSlider } from "../../fader/components/fader-gain-slider";
import { SendGainSlider } from "../../fader/components/send-gain-slider";
import { useEngineStore } from "../../../engine/stores/engine-store";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSendOnFader } from "@/features/routing/hooks/use-send-on-fader";

export function BusStripFader({
  index,
  isDisabled,
}: {
  index: number;
  isDisabled: boolean;
}) {
  const { active, mode, targetChannelIndex } = useSendOnFader();
  const gainDb = useEngineStore(
    (store) => store.state?.buses[index]?.gain_db ?? 0,
  );
  const setBusGain = useEngineStore((store) => store.setBusGain);
  const sendLevel = useRoutingStore((store) =>
    active && mode === "channel-source" && targetChannelIndex !== null
      ? (store.snapshot?.channel_routes[targetChannelIndex]?.sends[index]
          ?.level ?? 0)
      : 0,
  );
  const maxSendGain = useRoutingStore(
    (store) => store.snapshot?.buses[index]?.max_send_gain ?? 1,
  );
  const setSendLevel = useRoutingStore((store) => store.setSendLevel);

  if (active && mode === "channel-source" && targetChannelIndex !== null) {
    return (
      <SendGainSlider
        ariaLabel={`Bus ${index + 1} send from channel ${targetChannelIndex + 1}`}
        value={sendLevel}
        maxGain={maxSendGain}
        isDisabled={isDisabled}
        onChange={(value) => setSendLevel(targetChannelIndex, index, value)}
      />
    );
  }

  return (
    <FaderGainSlider
      ariaLabel={`Bus ${index + 1} fader`}
      value={gainDb}
      isDisabled={isDisabled}
      onChange={(value) => setBusGain(index, value)}
    />
  );
}
