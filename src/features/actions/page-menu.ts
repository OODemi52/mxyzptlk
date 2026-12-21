import {
  ChartBarIcon,
  EqualizerIcon,
  FadersIcon,
  FolderOpenIcon,
  HeadphonesIcon,
  MicrophoneIcon,
  RecordIcon,
  SlidersHorizontalIcon,
  SpeakerSlashIcon,
  StackIcon,
} from "@phosphor-icons/react/dist/ssr";
import type { ActionMenu, MenuAction } from "@/components/ui/actions/menu";
import {
  useConsoleStore,
  type ConsoleTab,
  type ConsoleHomeTab,
} from "@/features/console/stores/console-store";
import { isHomeTabSupported } from "@/features/console/home/navigation";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { useFaderBankStore } from "@/features/fader-bank/stores/fader-bank-store";
import { useMuteGroupsStore } from "@/features/mute-groups/stores/mute-groups-store";
import { groupName } from "@/features/mute-groups/group-menu";
import { names, slots } from "@/features/effects/rack";
import { libraryMenu } from "./utility-menu";
import { stripTitle } from "./navigation";

type Screen = Pick<
  ReturnType<typeof useConsoleStore.getState>,
  | "activeTab"
  | "activeHomeTab"
  | "activeSetupTab"
  | "activeLibraryTab"
  | "activeMeterTab"
  | "activeRoutingTab"
  | "activeEffect"
  | "rackVisible"
  | "activeMode"
>;

const shortcut = (
  label: string,
  target: Partial<Screen>,
  icon?: MenuAction["icon"],
): MenuAction => ({
  label,
  icon,
  run: () => {
    useFaderBankStore.getState().setExpanded(false);
    useConsoleStore.setState({ activeMode: null, ...target });
  },
});

const outputs = shortcut(
  "Program & monitor devices",
  { activeTab: "setup", activeSetupTab: "output" },
  HeadphonesIcon,
);
const diagnostics = shortcut(
  "Audio diagnostics",
  { activeTab: "setup", activeSetupTab: "engine" },
  SlidersHorizontalIcon,
);
const paths = shortcut(
  "Output paths",
  { activeTab: "routing", activeRoutingTab: "outputs" },
  FadersIcon,
);
const meters = shortcut("I/O meters", { activeTab: "meters", activeMeterTab: "io" }, ChartBarIcon);
const patch = shortcut(
  "Input patch",
  { activeTab: "routing", activeRoutingTab: "inputs" },
  MicrophoneIcon,
);

export function monitorShortcuts(): MenuAction[] {
  return [{ ...outputs, label: "Open output settings", divider: true }, paths, meters, diagnostics];
}

export function outputMenu(): ActionMenu {
  return { title: "Outputs", items: [outputs, paths, meters, diagnostics] };
}

export function recordingMenu(): ActionMenu {
  return {
    title: "Recorder",
    items: [
      shortcut("Open recorder", { activeMode: "utility" }, RecordIcon),
      shortcut(
        "Recorded sessions",
        { activeTab: "library", activeLibraryTab: "recordings" },
        FolderOpenIcon,
      ),
      outputs,
      diagnostics,
    ],
  };
}

export function groupsMenu(): ActionMenu {
  const groups = useMuteGroupsStore.getState().snapshot?.groups;
  return {
    title: "Inspect a mute group",
    detail: "Opens the membership list. Mutes stay as set.",
    valid: () => useMuteGroupsStore.getState().snapshot?.groups === groups,
    items: (groups ?? []).map((group, index) => ({
      icon: SpeakerSlashIcon,
      label: index + 1 + " · " + groupName(group, index),
      description: group.active ? "Active" : "Inactive",
      run: () => {
        useMuteGroupsStore.getState().setSelectedGroupIndex(index);
        useConsoleStore.setState({ activeMode: "mute-groups" });
      },
    })),
  };
}

const home: [ConsoleHomeTab, string][] = [
  ["home", "Overview"],
  ["config", "Input & filters"],
  ["gate", "Gate"],
  ["dynamics", "Dynamics"],
  ["eq", "Equalizer"],
  ["sends", "Sends"],
  ["main", "Main LR"],
];

// Console keys are navigation only. A secondary click never switches a route,
// enables an effect, toggles a mute or begins a recording.
export function pageMenu(page: ConsoleTab): ActionMenu {
  switch (page) {
    case "home": {
      const target = useSelectionStore.getState().selectedTarget;
      return {
        title: stripTitle(target),
        items: home
          .filter(([id]) => isHomeTabSupported(id, target.kind))
          .map(([activeHomeTab, label]) => shortcut(label, { activeTab: "home", activeHomeTab })),
      };
    }
    case "meters":
      return {
        title: "Meters",
        items: [
          shortcut(
            "Channel meters",
            { activeTab: "meters", activeMeterTab: "channels" },
            ChartBarIcon,
          ),
          shortcut("Bus meters", { activeTab: "meters", activeMeterTab: "buses" }, FadersIcon),
          shortcut("FX returns", { activeTab: "meters", activeMeterTab: "fx" }, StackIcon),
          meters,
          shortcut(
            "Real-time analyzer",
            { activeTab: "meters", activeMeterTab: "rta" },
            EqualizerIcon,
          ),
        ],
      };
    case "routing":
      return {
        title: "Routing",
        items: [
          patch,
          shortcut("Bus taps", { activeTab: "routing", activeRoutingTab: "taps" }, FadersIcon),
          paths,
        ],
      };
    case "setup":
      return {
        title: "Setup",
        items: [
          shortcut("Mixer input", { activeTab: "setup", activeSetupTab: "input" }, MicrophoneIcon),
          outputs,
          diagnostics,
          shortcut("Strip labels", { activeTab: "setup", activeSetupTab: "labels" }),
        ],
      };
    case "effects":
      return {
        title: "Effects",
        items: [
          shortcut("Rack overview", { activeTab: "effects", rackVisible: true }, StackIcon),
          ...slots.map((activeEffect) =>
            shortcut(names[activeEffect], {
              activeTab: "effects",
              activeEffect,
              rackVisible: false,
            }),
          ),
          shortcut("FX meters", { activeTab: "meters", activeMeterTab: "fx" }, ChartBarIcon),
        ],
      };
    case "library":
      return libraryMenu();
  }
}
