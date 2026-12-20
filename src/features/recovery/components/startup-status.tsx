import { useEffect, useState } from "react";

// React has replaced the static startup shell by now. A stalled IPC promise
// can leave the mixer here even though the audio thread is still working.
export function StartupStatus({ failed }: { failed: boolean }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setSlow(true), 7000);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div className="grid min-h-screen place-items-center bg-canvas px-6 text-ink" role="status">
      <div className="max-w-lg space-y-3 text-center">
        <div className="text-lg font-semibold">
          {failed ? "Mixer controls unavailable" : "Loading mixer controls…"}
        </div>
        {(failed || slow) && (
          <>
            <p className="text-sm text-ink-muted">
              {failed
                ? "We couldn’t read the current mix."
                : "The mix is taking longer than usual to load."}{" "}
              Audio may still be running. Reload the interface to reconnect.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-md border border-amber-300/50 px-3 py-2 text-sm text-amber-200"
            >
              Reload interface
            </button>
          </>
        )}
      </div>
    </div>
  );
}
