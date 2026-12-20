import { InputGainKnob } from "@/components/ui/knob/knob";

import { useEngineStore } from "../../../engine/stores/engine-store";
import { FaderActionButton } from "../../fader/components/fader-action-button";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { useSendOnFader } from "@/features/routing/hooks/use-send-on-fader";

type BusActionButtonProps = {
  index: number;
  className: string;
  inactiveClassName: string;
  isDisabled: boolean;
};

export function BusSoloButton({
  index,
  className,
  inactiveClassName,
  isDisabled,
}: BusActionButtonProps) {
  const soloActive = useEngineStore(
    (store) => store.state?.buses[index]?.solo ?? false,
  );
  const setBusSolo = useEngineStore((store) => store.setBusSolo);

  return (
    <FaderActionButton
      label="Solo"
      isActive={soloActive}
      className={className}
      inactiveClassName={inactiveClassName}
      isDisabled={isDisabled}
      onPress={() => setBusSolo(index, !soloActive)}
      activeFillColor="#f0a930"
      activeGlowColor="rgba(240,169,48,0.5)"
    />
  );
}

export function BusMuteButton({
  index,
  className,
  inactiveClassName,
  isDisabled,
}: BusActionButtonProps) {
  const { active, mode, targetChannelIndex } = useSendOnFader();
  const muted = useEngineStore(
    (store) => store.state?.buses[index]?.muted ?? false,
  );
  const setBusMute = useEngineStore((store) => store.setBusMute);
  const sendEnabled = useRoutingStore((store) =>
    active && mode === "channel-source" && targetChannelIndex !== null
      ? (store.snapshot?.channel_routes[targetChannelIndex]?.sends[index]
          ?.enabled ?? false)
      : false,
  );
  const setSendEnabled = useRoutingStore((store) => store.setSendEnabled);
  const buttonActive =
    active && mode === "channel-source" ? !sendEnabled : muted;

  return (
    <FaderActionButton
      label="Mute"
      isActive={buttonActive}
      className={className}
      inactiveClassName={inactiveClassName}
      isDisabled={isDisabled}
      onPress={() => {
        if (
          active &&
          mode === "channel-source" &&
          targetChannelIndex !== null
        ) {
          setSendEnabled(targetChannelIndex, index, buttonActive);
          return;
        }
        setBusMute(index, !muted);
      }}
      activeFillColor="#ef4444"
      activeGlowColor="rgba(239,68,68,0.55)"
    />
  );
}

export function BusTrimPlaceholder() {
  return (
    <InputGainKnob
      value={0}
      min={-12}
      max={12}
      step={0.5}
      label="Trim"
      isDisabled
      onChange={() => {}}
    />
  );
}
