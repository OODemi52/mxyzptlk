import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr";
import { useRef, useState } from "react";

import { soundcheckReport, type DiagnosticsState } from "@/features/audio-devices/diagnostics";

type Props = { state: DiagnosticsState; blockSize?: number };

export function SoundcheckReport({ state, blockSize }: Props) {
  // Freeze on open so a fresh poll never changes text under a selection.
  const snapshot = () =>
    soundcheckReport(state, blockSize, import.meta.env.VITE_MIXER_BUILD || "Local build");
  const [report, setReport] = useState(snapshot);
  const [feedback, setFeedback] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const [copying, setCopying] = useState(false);
  const copy = async () => {
    setCopying(true);
    try {
      await navigator.clipboard.writeText(report);
      setFeedback("Copied");
      if (document.activeElement === document.body) field.current?.focus({ preventScroll: true });
    } catch {
      field.current?.focus();
      field.current?.select();
      setFeedback("Press ⌘C");
    } finally {
      setCopying(false);
    }
  };
  return (
    <div className="soundcheck-report">
      <p>Snapshot of the last check. Excludes audio and device names.</p>
      <textarea
        ref={field}
        aria-label="Soundcheck report"
        readOnly
        value={report}
        spellCheck={false}
      />
      <div className="diagnostic-period">
        <button
          type="button"
          disabled={copying}
          onClick={() => {
            setReport(snapshot());
            setFeedback("");
            if (field.current) {
              field.current.focus({ preventScroll: true });
              field.current.setSelectionRange(0, 0);
              field.current.scrollTop = 0;
            }
          }}
        >
          Refresh snapshot
        </button>
        <span role="status">{feedback}</span>
        <button type="button" disabled={copying} onClick={() => void copy()}>
          <ClipboardTextIcon aria-hidden="true" /> Copy report
        </button>
      </div>
    </div>
  );
}
