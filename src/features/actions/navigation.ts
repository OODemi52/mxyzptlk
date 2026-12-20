import { type ConsoleHomeTab, useConsoleStore } from "@/features/console/stores/console-store";
import { getSupportedHomeTab } from "@/features/console/home/navigation";
import { useFaderBankStore } from "@/features/fader-bank/stores/fader-bank-store";
import { bankSize } from "@/features/fader-bank/utils/bank";
import {
  useSelectionStore,
  type SelectionTarget,
} from "@/features/selection/stores/selection-store";
import { getResolvedSelectionIdentity } from "@/features/routing/strip-identity";
import { useRoutingStore } from "@/features/routing/stores/routing-store";

export function stripTitle(target: SelectionTarget) {
  const identity = getResolvedSelectionIdentity(useRoutingStore.getState().snapshot, target);
  return target.kind === "master" ? identity.name : identity.secondaryLabel + " · " + identity.name;
}

export function revealStrip(target: SelectionTarget) {
  const bank = useFaderBankStore.getState();
  if (target.kind !== "master") {
    const page = Math.floor(target.index / bankSize);
    if (target.kind === "channel") bank.setChannelBankIndex(page);
    else bank.setBusBankIndex(page);
    bank.setBankLayer(target.kind);
  }
  bank.setExpanded(false);
  useSelectionStore.getState().setSelectedTarget(target);
}

export function inspectStrip(target: SelectionTarget, tab: ConsoleHomeTab = "home") {
  revealStrip(target);
  useConsoleStore.setState({
    activeTab: "home",
    activeMode: null,
    activeHomeTab: getSupportedHomeTab(tab, target.kind),
  });
}
