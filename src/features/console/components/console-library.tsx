import { PresetLibrary } from "@/features/presets/preset-library";
import { Button } from "@heroui/react";
import { ProfilesPage } from "@/features/profiles/components/profiles-page";
import { RecordingSessions } from "@/features/recording/components/recording-sessions";
import { useConsoleStore } from "../stores/console-store";

export function ConsoleLibrary() {
  const tab = useConsoleStore((state) => state.activeLibraryTab);
  const setTab = useConsoleStore((state) => state.setActiveLibraryTab);
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-hidden">
      <div className="flex shrink-0 gap-2" role="group" aria-label="Library sections">
        {(["profiles", "presets", "recordings"] as const).map((key) => (
          <Button
            key={key}
            size="sm"
            variant="ghost"
            aria-pressed={tab === key}
            className={`h-7 text-xs font-semibold ${tab === key ? "bg-white/10 text-amber-300" : "text-ink-muted"}`}
            onPress={() => setTab(key)}
          >
            {key === "profiles" ? "Mix profiles" : key === "presets" ? "Presets" : "Recordings"}
          </Button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {tab === "profiles" ? (
          <ProfilesPage />
        ) : tab === "presets" ? (
          <PresetLibrary />
        ) : (
          <RecordingSessions />
        )}
      </div>
    </div>
  );
}
