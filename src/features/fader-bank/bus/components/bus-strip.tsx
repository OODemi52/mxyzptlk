import {
  FADER_ACTION_BUTTON_CLASS,
  FADER_INACTIVE_ACTION_BUTTON_CLASS,
  FaderStrip,
} from "../../fader/components/fader-strip";
import { useFaderBankStore } from "../../stores/fader-bank-store";
import { bankSize } from "../../utils/bank";
import { useEngineStore } from "../../../engine/stores/engine-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { BusMuteButton, BusSoloButton } from "./bus-strip-controls";
import { StripPan } from "@/features/routing/components/strip-pan";
import { BusStripFader } from "./bus-strip-fader";
import { BusStripLabel } from "./bus-strip-label";
import { BusStripMeter } from "./bus-strip-meter";

type BusStripProps = {
  index: number;
};

export function BusStrip({ index }: BusStripProps) {
  const bus = useEngineStore((store) => Boolean(store.state?.buses[index]));
  const isSelected = useSelectionStore(
    (store) => store.selectedTarget.kind === "bus" && store.selectedTarget.index === index,
  );
  const setSelectedTarget = useSelectionStore((store) => store.setSelectedTarget);

  if (!bus) {
    return null;
  }

  const isDisabled = false;

  return (
    <FaderStrip
      target={{ kind: "bus", index }}
      isDisabled={isDisabled}
      isSelected={isSelected}
      onSelect={() => {
        const bank = useFaderBankStore.getState();
        if (bank.expanded) bank.setBusBankIndex(Math.floor(index / bankSize));
        setSelectedTarget({ kind: "bus", index });
      }}
      selectionTone={{
        fillColor: "#22d3ee",
        glowColor: "rgba(34,211,238,0.5)",
      }}
      topControl={<StripPan target={{ kind: "bus", index }} />}
      meter={<BusStripMeter index={index} />}
      soloControl={
        <BusSoloButton
          index={index}
          className={FADER_ACTION_BUTTON_CLASS}
          inactiveClassName={FADER_INACTIVE_ACTION_BUTTON_CLASS}
          isDisabled={isDisabled}
        />
      }
      label={<BusStripLabel index={index} />}
      muteControl={
        <BusMuteButton
          index={index}
          className={FADER_ACTION_BUTTON_CLASS}
          inactiveClassName={FADER_INACTIVE_ACTION_BUTTON_CLASS}
          isDisabled={isDisabled}
        />
      }
      faderControl={<BusStripFader index={index} isDisabled={isDisabled} />}
      footer={<p className="text-zinc-500">B{index + 1}</p>}
    />
  );
}
