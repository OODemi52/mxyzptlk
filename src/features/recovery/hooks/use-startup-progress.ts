import { useLayoutEffect } from "react";

// One surface covers both module loading and the initial IPC reads. Dismiss
// only after the complete mixer has committed, even during WebView recovery.
export function useStartupProgress(
  engine: boolean,
  routing: boolean,
  pairs: boolean,
  groups: boolean,
  failed: boolean,
) {
  useLayoutEffect(() => {
    if (!document.getElementById("mixer-start")) return;
    const pending = [
      !engine && "engine",
      !routing && "routing",
      !pairs && "pairs",
      !groups && "mute groups",
    ].filter(Boolean);
    document.dispatchEvent(
      new CustomEvent("mixer:startup", {
        detail: { ready: pending.length === 0, pending, failed },
      }),
    );
  }, [engine, routing, pairs, groups, failed]);
}
