import {
  FADER_ACTION_BUTTON_CLASS,
  FADER_INACTIVE_ACTION_BUTTON_CLASS,
  FaderStrip,
} from "../../fader/components/fader-strip";
import { useFaderBankStore } from "../../stores/fader-bank-store";
import { bankSize } from "../../utils/bank";
import { useEngineStore } from "../../../engine/stores/engine-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import {
  ChannelInputGainControl,
  ChannelMuteButton,
  ChannelSoloButton,
} from "./channel-strip-controls";
import { ChannelStripFader } from "./channel-strip-fader";
import { ChannelStripLabel } from "./channel-strip-label";
import { ChannelStripMeter } from "./channel-strip-meter";
import { useChannelSourceActive } from "@/features/routing/hooks/use-channel-source-active";

type ChannelStripProps = {
  index: number;
};

export function ChannelStrip({ index }: ChannelStripProps) {
  const hasChannel = useEngineStore((store) => Boolean(store.state?.channels[index]));
  const isActive = useChannelSourceActive(index);
  const isSelected = useSelectionStore(
    (store) => store.selectedTarget.kind === "channel" && store.selectedTarget.index === index,
  );
  const setSelectedTarget = useSelectionStore((store) => store.setSelectedTarget);

  if (!hasChannel) {
    return null;
  }

  const isDisabled = !isActive;

  return (
    <FaderStrip
      target={{ kind: "channel", index }}
      isDisabled={isDisabled}
      isSelected={isSelected}
      onSelect={() => {
        const bank = useFaderBankStore.getState();
        if (bank.expanded) bank.setChannelBankIndex(Math.floor(index / bankSize));
        setSelectedTarget({ kind: "channel", index });
      }}
      selectionTone={{
        fillColor: "#6ddc7e",
        glowColor: "rgba(109,220,126,0.5)",
      }}
      topControl={<ChannelInputGainControl index={index} isDisabled={isDisabled} />}
      meter={<ChannelStripMeter index={index} />}
      soloControl={
        <ChannelSoloButton
          index={index}
          className={FADER_ACTION_BUTTON_CLASS}
          inactiveClassName={FADER_INACTIVE_ACTION_BUTTON_CLASS}
          isDisabled={isDisabled}
        />
      }
      label={<ChannelStripLabel index={index} isDisabled={isDisabled} />}
      muteControl={
        <ChannelMuteButton
          index={index}
          className={FADER_ACTION_BUTTON_CLASS}
          inactiveClassName={FADER_INACTIVE_ACTION_BUTTON_CLASS}
          isDisabled={isDisabled}
        />
      }
      faderControl={
        <ChannelStripFader index={index} minValue={-60} maxValue={12} isDisabled={isDisabled} />
      }
      footer={<p className="text-zinc-500">{index + 1}</p>}
    />
  );
}
