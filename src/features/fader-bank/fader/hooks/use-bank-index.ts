import { useEffect, useMemo } from "react";

import type { SelectionTarget } from "@/features/selection/stores/selection-store";
import { bankWindow } from "../../utils/bank";
import { useFaderBankStore } from "../../stores/fader-bank-store";

type BankTargetKind = Extract<SelectionTarget["kind"], "channel" | "bus">;

type UseBankIndexParams = {
  totalItems: number;
  bankIndex: number;
  setBankIndex: (index: number) => void;
  selectedTarget: SelectionTarget;
  setSelectedTarget: (target: SelectionTarget) => void;
  targetKind: BankTargetKind;
};

export function useBankIndex({
  totalItems,
  bankIndex,
  setBankIndex,
  selectedTarget,
  setSelectedTarget,
  targetKind,
}: UseBankIndexParams) {
  const expanded = useFaderBankStore((s) => s.expanded);
  const bank = useMemo(
    () => bankWindow(totalItems, bankIndex, expanded),
    [totalItems, bankIndex, expanded],
  );

  useEffect(() => {
    if (bank.storedIndex !== bankIndex) setBankIndex(bank.storedIndex);
  }, [bank, bankIndex, setBankIndex]);

  useEffect(() => {
    if (totalItems === 0) {
      return;
    }
    if (
      selectedTarget.kind === targetKind &&
      (selectedTarget.index < 0 || selectedTarget.index >= totalItems)
    ) {
      setSelectedTarget({ kind: "master" });
    }
  }, [selectedTarget, setSelectedTarget, targetKind, totalItems]);

  return {
    ...bank,
    totalItems,
    setBankIndex: (index: number) => setBankIndex(bank.storedPage(index)),
  };
}
