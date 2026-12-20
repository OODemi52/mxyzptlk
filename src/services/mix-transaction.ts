import { needsMixSync, pauseLatestWrites, setMixSyncRequired } from "./latest-write";
import { cancelCoreQueries, retryMixSync, syncCoreState } from "./sync-core-state";

let transactionActive = false;

/** Drain gestures, perform a mix change, then restore authoritative controls. */
export async function runMixTransaction(
  action: () => Promise<void>,
  { stopPlayback = false }: { stopPlayback?: boolean } = {},
): Promise<void> {
  if (transactionActive) {
    throw new Error("Another mixer operation is already in progress.");
  }
  const checkReady = () => {
    if (needsMixSync() && !stopPlayback) {
      throw new Error("Refresh the mix before making another change.");
    }
  };
  checkReady();
  transactionActive = true;
  let resumeWrites: (() => void) | null = null;
  let refreshAfterStop = false;

  try {
    resumeWrites = await pauseLatestWrites();
    checkReady(); // An in-flight gesture may have failed during the drain.
    await cancelCoreQueries();
    try {
      await action();
    } finally {
      if (needsMixSync()) {
        // Already stale. A slow read after Pause or Program Off must not
        // hold up another Stop or Mute while the display recovers.
        refreshAfterStop = true;
      } else {
        try {
          await syncCoreState();
        } catch (error) {
          // Preserve the command's actual outcome. A successful recall or save
          // must not be offered again just because the subsequent read failed.
          console.warn("Could not refresh mix after command", error);
          setMixSyncRequired(true);
        }
      }
    }
  } finally {
    resumeWrites?.();
    transactionActive = false;
    if (refreshAfterStop) {
      void retryMixSync().catch(() => {
        // The existing out-of-date notice continues to retry.
      });
    }
  }
}
