import { useEngineStore } from "../../../engine/stores/engine-store";
import { useFaderBankStore } from "../../stores/fader-bank-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { useBankIndex } from "../../fader/hooks/use-bank-index";

export function useBusBank() {
  const totalBuses = useEngineStore((store) => store.state?.buses.length ?? 0);
  const busBankIndex = useFaderBankStore((store) => store.busBankIndex);
  const setBusBankIndex = useFaderBankStore((store) => store.setBusBankIndex);
  const selectedTarget = useSelectionStore((store) => store.selectedTarget);
  const setSelectedTarget = useSelectionStore(
    (store) => store.setSelectedTarget,
  );

  const bank = useBankIndex({
    totalItems: totalBuses,
    bankIndex: busBankIndex,
    setBankIndex: setBusBankIndex,
    selectedTarget,
    setSelectedTarget,
    targetKind: "bus",
  });

  return {
    busBankIndex: bank.bankIndex,
    bankCount: bank.bankCount,
    bankSize: bank.bankSize,
    totalBuses,
    visibleBusIndices: bank.visibleIndices,
    setBusBankIndex: bank.setBankIndex,
  };
}
