import { InputGainKnob } from "@/components/ui/knob/knob";

import { useEngineStore } from "../../../engine/stores/engine-store";
import { FaderActionButton } from "../../fader/components/fader-action-button";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSendOnFader } from "@/features/routing/hooks/use-send-on-fader";

export function ChannelInputGainControl({
  index,
  isDisabled,
}: {
  index: number;
  isDisabled: boolean;
}) {
  const inputGainDb = useEngineStore((store) => store.state?.channels[index]?.input_gain_db ?? 0);
  const setChannelInputGain = useEngineStore((store) => store.setChannelInputGain);

  return (
    <InputGainKnob
      control="trim"
      detail={`Channel ${index + 1}`}
      label="Trim"
      value={inputGainDb}
      max={Math.max(24, inputGainDb)}
      isDisabled={isDisabled}
      onChange={(value) => setChannelInputGain(index, value)}
    />
  );
}

type ChannelActionButtonProps = {
  index: number;
  className: string;
  inactiveClassName: string;
  isDisabled: boolean;
};

export function ChannelSoloButton({
  index,
  className,
  inactiveClassName,
  isDisabled,
}: ChannelActionButtonProps) {
  const soloActive = useEngineStore((store) => store.state?.channels[index]?.solo ?? false);
  const setChannelSolo = useEngineStore((store) => store.setChannelSolo);

  return (
    <FaderActionButton
      label="Solo"
      isActive={soloActive}
      className={className}
      inactiveClassName={inactiveClassName}
      isDisabled={isDisabled}
      onPress={() => setChannelSolo(index, !soloActive)}
      activeFillColor="#f0a930"
      activeGlowColor="rgba(240,169,48,0.5)"
    />
  );
}

export function ChannelMuteButton({
  index,
  className,
  inactiveClassName,
  isDisabled,
}: ChannelActionButtonProps) {
  const { active, mode, targetBusIndex } = useSendOnFader();
  const muted = useEngineStore((store) => store.state?.channels[index]?.muted ?? false);
  const setChannelMute = useEngineStore((store) => store.setChannelMute);
  const sendEnabled = useRoutingStore((store) =>
    active && mode === "bus-target" && targetBusIndex !== null
      ? (store.snapshot?.channel_routes[index]?.sends[targetBusIndex]?.enabled ?? false)
      : false,
  );
  const setSendEnabled = useRoutingStore((store) => store.setSendEnabled);
  const buttonActive = active && mode === "bus-target" ? !sendEnabled : muted;

  return (
    <FaderActionButton
      label="Mute"
      send={
        active && mode === "bus-target" && targetBusIndex !== null
          ? { channel: index, bus: targetBusIndex }
          : undefined
      }
      isActive={buttonActive}
      className={className}
      inactiveClassName={inactiveClassName}
      isDisabled={isDisabled}
      onPress={() => {
        if (active && mode === "bus-target" && targetBusIndex !== null) {
          setSendEnabled(index, targetBusIndex, buttonActive);
          return;
        }
        setChannelMute(index, !muted);
      }}
      activeFillColor="#ef4444"
      activeGlowColor="rgba(239,68,68,0.55)"
    />
  );
}
