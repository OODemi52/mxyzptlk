import { exportLabel, exportProgress, playbackLabel } from "../format";
import { usePlaybackStatus } from "../hooks/use-playback-status";
import { useExportStatus } from "../hooks/use-export-status";
import { useConsoleStore } from "@/features/console/stores/console-store";

export function PlaybackIndicator() {
  const { data, error, isLoading } = usePlaybackStatus({ poll: true });
  const { data: exportStatus, error: exportError } = useExportStatus({ poll: true });

  const showPlayback = !isLoading && (error || data?.active || data?.error);
  const showExport = exportError || exportStatus?.exporting || exportStatus?.cancelling || exportStatus?.error;
  if (!showPlayback && !showExport) return null;

  const label = error ? "Playback status unavailable" : playbackLabel(data);
  const openUtility = () => {
    const navigation = useConsoleStore.getState();
    if (navigation.activeMode !== "utility") navigation.toggleMode("utility");
  };
  return (
    <>
    {showPlayback && <button
      type="button"
      className={`pointer-events-auto shrink-0 text-[0.62rem] font-semibold ${data?.program_enabled ? "text-red-300" : "text-amber-300"}`}
      aria-label={`${label}. Open playback controls`}
      title={error?.message ?? data?.error ?? label}
      onClick={openUtility}
    >
      {error || data?.error ? "! PLAYBACK" : data?.program_enabled ? "PLAYBACK → PROGRAM" : "PLAYBACK · MONITOR"}
    </button>}
    {showExport && <button
      type="button"
      className="pointer-events-auto shrink-0 text-[0.62rem] font-semibold tabular-nums text-amber-300"
      aria-label={`${exportError ? "Export status unavailable" : exportLabel(exportStatus)}. Open export controls`}
      title={exportError?.message ?? exportStatus?.error ?? exportLabel(exportStatus)}
      onClick={openUtility}
    >
      {exportError || exportStatus?.error ? "! EXPORT" : exportStatus?.cancelling ? "CANCELLING" : `EXPORT ${Math.floor(exportProgress(exportStatus) * 100)}%`}
    </button>}
    </>
  );
}
