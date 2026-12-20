import { useEngineStore } from "../../../engine/stores/engine-store";
import { useFaderBankStore } from "../../stores/fader-bank-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { useBankIndex } from "../../fader/hooks/use-bank-index";

export function useChannelBank() {
  const totalChannels = useEngineStore(
    (store) => store.state?.channels.length ?? 0,
  );
  const channelBankIndex = useFaderBankStore((store) => store.channelBankIndex);
  const setChannelBankIndex = useFaderBankStore(
    (store) => store.setChannelBankIndex,
  );
  const selectedTarget = useSelectionStore((store) => store.selectedTarget);
  const setSelectedTarget = useSelectionStore(
    (store) => store.setSelectedTarget,
  );

  const bank = useBankIndex({
    totalItems: totalChannels,
    bankIndex: channelBankIndex,
    setBankIndex: setChannelBankIndex,
    selectedTarget,
    setSelectedTarget,
    targetKind: "channel",
  });

  return {
    channelBankIndex: bank.bankIndex,
    bankCount: bank.bankCount,
    bankSize: bank.bankSize,
    totalChannels,
    visibleChannelIndices: bank.visibleIndices,
    setChannelBankIndex: bank.setBankIndex,
  };
}
