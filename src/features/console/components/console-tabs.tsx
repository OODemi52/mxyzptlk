import { menuRef, openMenu } from "@/components/ui/actions/menu";
import { utilityMenu } from "@/features/actions/utility-menu";
import { groupsMenu, pageMenu } from "@/features/actions/page-menu";
import { Button } from "@heroui/react";
import type { CSSProperties } from "react";

import type { ConsoleMode, ConsoleTab } from "../stores/console-store";

type PageKey = {
  key: ConsoleTab;
  label: string;
  color: string;
  glow: string;
};

type ModeKey = {
  key: ConsoleMode;
  label: string;
  color: string;
  glow: string;
};

const GREEN = "#6ddc7e";
const GREEN_GLOW = "rgba(109,220,126,0.55)";
const ORANGE = "#f0a930";
const ORANGE_GLOW = "rgba(240,169,48,0.55)";
const RED = "#ef4444";
const RED_GLOW = "rgba(239,68,68,0.55)";

const PAGE_KEYS: PageKey[] = [
  { key: "home", label: "HOME", color: GREEN, glow: GREEN_GLOW },
  { key: "meters", label: "METERS", color: ORANGE, glow: ORANGE_GLOW },
  { key: "routing", label: "ROUTING", color: ORANGE, glow: ORANGE_GLOW },
  { key: "setup", label: "SETUP", color: ORANGE, glow: ORANGE_GLOW },
  { key: "library", label: "LIBRARY", color: ORANGE, glow: ORANGE_GLOW },
  { key: "effects", label: "EFFECTS", color: ORANGE, glow: ORANGE_GLOW },
];

const MODE_KEYS: ModeKey[] = [
  { key: "mute-groups", label: "MUTE GRP", color: RED, glow: RED_GLOW },
  { key: "utility", label: "UTILITY", color: GREEN, glow: GREEN_GLOW },
];

const keyStyle = (isActive: boolean, color: string, glow: string): CSSProperties => ({
  color: isActive ? color : "#f4f4f5",
  textShadow: isActive ? `0 0 8px ${glow}` : "none",
});

type ConsoleTabsProps = {
  activeTab: ConsoleTab;
  activeMode: ConsoleMode | null;
  onTabChange: (tab: ConsoleTab) => void;
  onModeToggle: (mode: ConsoleMode) => void;
};

export function ConsoleTabs({
  activeTab,
  activeMode,
  onTabChange,
  onModeToggle,
}: ConsoleTabsProps) {
  return (
    <div className="console-tabs-shell w-full rounded-md border border-zinc-600/50 p-1.5 shadow-inner shadow-black/55">
      <div role="group" aria-label="Console pages" className="flex flex-col gap-1">
        {PAGE_KEYS.map((tab) => {
          const isActive = !activeMode && activeTab === tab.key;
          return (
            <Button
              key={tab.key}
              ref={menuRef(() => pageMenu(tab.key))}
              aria-pressed={isActive}
              variant="ghost"
              size="sm"
              className="console-nav-key"
              style={keyStyle(isActive, tab.color, tab.glow)}
              onPress={() => onTabChange(tab.key)}
            >
              {tab.label}
            </Button>
          );
        })}
      </div>
      <div className="mx-1 my-1.5 h-px bg-zinc-500/60" />
      <div role="group" aria-label="Console modes" className="flex flex-col gap-1">
        {MODE_KEYS.map((mode) => {
          const isActive = activeMode === mode.key;
          return (
            <Button
              key={mode.key}
              ref={menuRef(mode.key === "utility" ? utilityMenu : groupsMenu)}
              aria-haspopup={mode.key === "utility" ? "menu" : undefined}
              aria-pressed={isActive}
              variant="ghost"
              size="sm"
              className="console-nav-key"
              style={keyStyle(isActive, mode.color, mode.glow)}
              onPress={(event) =>
                mode.key === "utility"
                  ? openMenu(utilityMenu(), event.target)
                  : onModeToggle(mode.key)
              }
            >
              {mode.label}
            </Button>
          );
        })}
      </div>
    </div>
  );
}
