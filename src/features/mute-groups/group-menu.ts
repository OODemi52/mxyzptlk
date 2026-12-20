import { PencilSimpleIcon, SlidersHorizontalIcon } from "@phosphor-icons/react/dist/ssr";
import type { ActionMenu } from "@/components/ui/actions/menu";
import { inspectStrip, stripTitle } from "@/features/actions/navigation";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { useFaderBankStore } from "@/features/fader-bank/stores/fader-bank-store";
import type { StripTarget } from "@/features/routing/types";
import { useMuteGroupsStore } from "./stores/mute-groups-store";
import type { MuteGroupSnapshot } from "./types";

export function groupName(group: MuteGroupSnapshot, index: number) {
  return group.name.trim() || `Mute ${index + 1}`;
}

export function groupMenu(index: number, group: MuteGroupSnapshot): ActionMenu {
  const current = () => useMuteGroupsStore.getState().snapshot?.groups[index] === group;
  const open = (rename: boolean) => {
    useFaderBankStore.getState().setExpanded(false);
    useMuteGroupsStore.getState().setSelectedGroupIndex(index);
    useConsoleStore.setState({ activeMode: "mute-groups" });
    requestAnimationFrame(() => {
      if (
        !current() ||
        useConsoleStore.getState().activeMode !== "mute-groups" ||
        useMuteGroupsStore.getState().selectedGroupIndex !== index
      )
        return;
      if (rename) {
        const field = document.querySelector<HTMLInputElement>("#mute-group-name");
        field?.focus();
        field?.select();
      } else {
        document
          .querySelector<HTMLButtonElement>('.group-editor button[aria-pressed="true"]')
          ?.focus();
      }
    });
  };
  const channels = group.channels.filter(Boolean).length;
  const buses = group.buses.filter(Boolean).length;
  return {
    title: `Mute group ${index + 1} · ${groupName(group, index)}`,
    detail: [
      group.active ? "Active" : "Inactive",
      channels + (channels === 1 ? " channel" : " channels"),
      buses + (buses === 1 ? " bus" : " buses"),
    ].join(" · "),
    valid: current,
    items: [
      { label: "Inspect group", icon: SlidersHorizontalIcon, run: () => open(false) },
      { label: "Rename group…", icon: PencilSimpleIcon, run: () => open(true) },
    ],
  };
}

export function memberMenu(
  index: number,
  group: MuteGroupSnapshot,
  target: StripTarget,
): ActionMenu {
  const title = stripTitle(target);
  const assigned = (target.kind === "channel" ? group.channels : group.buses)[target.index];
  return {
    title,
    detail: `${groupName(group, index)} · ${assigned ? "Assigned" : "Unassigned"}`,
    valid: () => {
      const state = useMuteGroupsStore.getState();
      return (
        state.selectedGroupIndex === index &&
        state.snapshot?.groups[index] === group &&
        stripTitle(target) === title
      );
    },
    items: [
      {
        label: "Inspect " + target.kind,
        icon: SlidersHorizontalIcon,
        run: () => inspectStrip(target),
      },
    ],
  };
}
