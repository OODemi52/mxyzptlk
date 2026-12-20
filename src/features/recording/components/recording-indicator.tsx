import { recordingLabel } from "../format";
import { useRecordingStatus } from "../hooks/use-recording-status";
import { useConsoleStore } from "@/features/console/stores/console-store";

export function RecordingIndicator() {
  const { data, error, isLoading } = useRecordingStatus({ poll: true });
  const label = error ? "Recording status unavailable" : recordingLabel(data);

  if (isLoading || (!error && !data?.recording && !data?.finishing && !data?.error)) {
    return null;
  }

  return (
    <button
      type="button"
      className={`pointer-events-auto shrink-0 text-[0.62rem] font-semibold tabular-nums ${error || data?.error ? "text-amber-300" : "text-red-400"}`}
      aria-label={`${label}. Open recording controls`}
      title={error instanceof Error ? error.message : data?.error ?? label}
      onClick={() => {
        const navigation = useConsoleStore.getState();
        if (navigation.activeMode !== "utility") navigation.toggleMode("utility");
      }}
    >
      {error || data?.error ? "! REC" : data?.finishing ? "Saving…" : "● REC"}
    </button>
  );
}
