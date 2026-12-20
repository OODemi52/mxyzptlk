import { ConsoleHome } from "./console-home";
import { ConsoleMeters } from "./console-meters";
import { ConsoleRouting } from "./console-routing";
import { ConsoleEffects } from "./console-effects";
import { ConsoleMuteGroups } from "./console-mute-groups";
import type { ConsoleMode, ConsoleTab } from "../stores/console-store";
import { ConsoleSetup } from "./console-setup";
import { RecordingPage } from "@/features/recording/components/recording-page";
import { ConsoleLibrary } from "./console-library";

const placeholders: Record<ConsoleTab, string> = {
  home: "Home",
  meters: "Meters",
  routing: "Routing",
  setup: "Setup",
  library: "Library",
  effects: "Effects",
};

type ConsoleContentProps = {
  tab: ConsoleTab;
  mode: ConsoleMode | null;
};

export function ConsoleContent({ tab, mode }: ConsoleContentProps) {
  if (mode === "mute-groups") {
    return <ConsoleMuteGroups />;
  }
  if (mode === "utility") {
    return <RecordingPage />;
  }
  if (tab === "home") {
    return <ConsoleHome />;
  }
  if (tab === "meters") {
    return <ConsoleMeters />;
  }
  if (tab === "routing") {
    return <ConsoleRouting />;
  }
  if (tab === "effects") {
    return <ConsoleEffects />;
  }
  if (tab === "setup") {
    return <ConsoleSetup />;
  }
  if (tab === "library") {
    return <ConsoleLibrary />;
  }

  return (
    <div className="flex h-full w-full items-center justify-center text-sm uppercase tracking-[0.3em] text-ink-muted shadow-inner">
      {placeholders[tab]}
    </div>
  );
}
