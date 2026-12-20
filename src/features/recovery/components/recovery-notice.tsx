import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react/dist/ssr";
import { useUiRecovery } from "../hooks/use-ui-recovery";

export function RecoveryNotice({ isReady }: { isReady: boolean }) {
  const { diagnostics, error, dismiss, retry } = useUiRecovery(isReady);
  if (!diagnostics?.notice_pending && !error) return null;
  const duration = diagnostics?.last_recovery_duration_ms;
  return (
    <div role="status" className="notice warning">
      <ArrowCounterClockwiseIcon size={14} />
      <span
        className="truncate"
        title={error ?? "The interface restarted separately from the audio engine."}
      >
        {error
          ? "Recovery status unavailable"
          : `Interface recovered${duration == null ? "" : ` in ${duration} ms`}`}
      </span>
      <button type="button" onClick={() => void (error ? retry() : dismiss())}>
        {error ? "Retry" : "Dismiss"}
      </button>
    </div>
  );
}
