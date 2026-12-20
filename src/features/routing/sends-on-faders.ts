import { useFaderBankStore } from "@/features/fader-bank/stores/fader-bank-store";
import { bankSize } from "@/features/fader-bank/utils/bank";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { areWritesPaused, subscribeMixChanges } from "@/services/latest-write";
import { useRoutingStore } from "./stores/routing-store";

export function exitSends() {
  const routing = useRoutingStore.getState();
  if (routing.sendsOnFaderActive) routing.setSendsOnFaderActive(false);
}

// Arm the bank only after it shows the opposite layer. Moving to the other
// page of the same layer is fine. Never carry a hidden send mode through a
// new target, a mixer transaction or a detour to Main LR.
export function enterSends(peer?: number) {
  const target = useSelectionStore.getState().selectedTarget;
  if (target.kind === "master" || areWritesPaused()) return;
  const { snapshot, setSendsOnFaderActive } = useRoutingStore.getState();
  const channel = target.kind === "channel";
  if (!(channel ? snapshot?.channel_routes : snapshot?.buses)?.[target.index]) return;
  const bank = useFaderBankStore.getState();
  if (peer !== undefined) {
    const page = Math.floor(peer / bankSize);
    if (channel) bank.setBusBankIndex(page);
    else bank.setChannelBankIndex(page);
  }
  bank.setBankLayer(channel ? "bus" : "channel");
  setSendsOnFaderActive(true);
}

export function watchSendTarget() {
  const stopSelection = useSelectionStore.subscribe(
    ({ selectedTarget: next }, { selectedTarget: prev }) => {
      if (
        next.kind !== prev.kind ||
        next.kind === "master" ||
        prev.kind === "master" ||
        next.index !== prev.index
      )
        exitSends();
    },
  );
  const stopBank = useFaderBankStore.subscribe((next, prev) => {
    if (next.bankLayer !== prev.bankLayer) exitSends();
  });
  const stopMix = subscribeMixChanges(exitSends);
  return () => {
    stopSelection();
    stopBank();
    stopMix();
  };
}
