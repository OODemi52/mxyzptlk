import {
  BooksIcon,
  FolderOpenIcon,
  HeadphonesIcon,
  RecordIcon,
  SpeakerSlashIcon,
  SlidersHorizontalIcon,
} from "@phosphor-icons/react/dist/ssr";
import type { ActionMenu, MenuAction } from "@/components/ui/actions/menu";
import { useConsoleStore } from "@/features/console/stores/console-store";
import { useFaderBankStore } from "@/features/fader-bank/stores/fader-bank-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { contextLabel } from "@/features/presets/capture";
import { presetActions } from "@/features/presets/actions";
import { titles, type PresetContext } from "@/features/presets/model";
import { useRoutingStore } from "@/features/routing/stores/routing-store";
import { stripTitle } from "./navigation";
import { sendMenu } from "./send-menu";
import { stripMenu } from "./strip-menu";
import { processorMenu } from "./processing-menu";

export function libraryMenu(): ActionMenu {
  const open = (key: "profiles" | "recordings" | "presets") => {
    useFaderBankStore.getState().setExpanded(false);
    useConsoleStore.setState({ activeMode: null, activeTab: "library", activeLibraryTab: key });
  };
  return {
    title: "Library",
    items: [
      { label: "Mix profiles", icon: FolderOpenIcon, run: () => open("profiles") },
      { label: "Presets", icon: BooksIcon, run: () => open("presets") },
      { label: "Recordings", icon: RecordIcon, run: () => open("recordings") },
    ],
  };
}

export function inputPresetMenu(): ActionMenu {
  return {
    title: "Input patch",
    detail: "Copies and saves live assignments. Saved patches open in Review.",
    items: presetActions({ kind: "inputs" }),
  };
}

export function selectionActions(): ActionMenu {
  const target = useSelectionStore.getState().selectedTarget;
  const { activeTab, activeHomeTab, activeRoutingTab, activeEffect, sendPeerIndex } =
    useConsoleStore.getState();
  if (activeTab === "effects") {
    const ctx = { kind: "effect", effect: activeEffect } as const;
    return { title: contextLabel(ctx), items: presetActions(ctx) };
  }
  if (activeTab === "routing" && activeRoutingTab === "inputs") return inputPresetMenu();
  if (activeTab === "home" && target.kind !== "master") {
    if (activeHomeTab === "sends") {
      const count = useRoutingStore.getState().snapshot?.buses.length ?? 0;
      return target.kind === "channel"
        ? sendMenu(target.index, sendPeerIndex < count ? sendPeerIndex : 0)
        : sendMenu(sendPeerIndex, target.index);
    }
    if (activeHomeTab === "gate" || activeHomeTab === "eq" || activeHomeTab === "dynamics")
      return processorMenu(target, activeHomeTab);
  }
  return stripMenu(target);
}

export function utilityMenu(): ActionMenu {
  const { activeTab, activeMode, activeHomeTab, activeRoutingTab, activeEffect } =
    useConsoleStore.getState();
  const target = useSelectionStore.getState().selectedTarget;
  let ctx: PresetContext | null = null;
  if (activeTab === "effects") ctx = { kind: "effect", effect: activeEffect };
  else if (activeTab === "routing" && activeRoutingTab === "inputs") ctx = { kind: "inputs" };
  else if (target.kind !== "master") {
    const scope =
      activeTab === "home" &&
      (activeHomeTab === "eq" || activeHomeTab === "dynamics" || activeHomeTab === "gate")
        ? activeHomeTab
        : "all";
    ctx = { kind: "strip", target, scope };
  }
  const title = ctx ? contextLabel(ctx) : stripTitle(target);
  const detail =
    ctx?.kind === "strip"
      ? titles[ctx.scope]
      : ctx?.kind === "inputs"
        ? "Applied sources only"
        : undefined;
  const go = (patch: Partial<ReturnType<typeof useConsoleStore.getState>>) => {
    useFaderBankStore.getState().setExpanded(false);
    useConsoleStore.setState({ activeMode: null, ...patch });
  };
  const shortcuts: MenuAction[] = [
    {
      label: activeMode === "utility" ? "Close recorder" : "Open recorder",
      icon: RecordIcon,
      run: () => go({ activeMode: activeMode === "utility" ? null : "utility" }),
    },
    { label: "Mute groups", icon: SpeakerSlashIcon, run: () => go({ activeMode: "mute-groups" }) },
    {
      label: "Monitor & Program",
      icon: HeadphonesIcon,
      run: () => go({ activeTab: "setup", activeSetupTab: "output" }),
    },
    {
      label: "Audio diagnostics",
      icon: SlidersHorizontalIcon,
      run: () => go({ activeTab: "setup", activeSetupTab: "engine" }),
    },
  ];
  return {
    title: "Utility · " + title,
    detail,
    items: [
      ...(ctx ? presetActions(ctx) : libraryMenu().items),
      ...shortcuts.map((item, i) => (i ? item : { ...item, divider: true })),
    ],
  };
}
