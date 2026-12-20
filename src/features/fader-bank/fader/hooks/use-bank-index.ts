import { useEffect, useMemo } from "react";

import type { SelectionTarget } from "@/features/selection/stores/selection-store";
import { bankSize, getBankCount } from "../../utils/bank";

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
  const bankCount = getBankCount(totalItems);

  useEffect(() => {
    const nextIndex = Math.min(bankIndex, bankCount - 1);
    if (nextIndex !== bankIndex) {
      setBankIndex(nextIndex);
    }
  }, [bankCount, bankIndex, setBankIndex]);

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

  const visibleIndices = useMemo(() => {
    if (totalItems === 0) {
      return [] as number[];
    }
    const startIndex = bankIndex * bankSize;
    const endIndex = Math.min(totalItems, startIndex + bankSize);
    const count = endIndex - startIndex;
    const indices: number[] = [];
    for (let offset = 0; offset < count; offset += 1) {
      indices.push(startIndex + offset);
    }
    return indices;
  }, [bankIndex, totalItems]);

  return {
    bankIndex,
    bankCount,
    bankSize,
    totalItems,
    visibleIndices,
    setBankIndex,
  };
}
