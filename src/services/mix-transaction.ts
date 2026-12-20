import { pauseLatestWrites } from "./latest-write";
import { cancelCoreQueries, syncCoreState } from "./sync-core-state";

let transactionActive = false;

/** Drain gestures, perform a mix change, then restore authoritative controls. */
export async function runMixTransaction(action: () => Promise<void>): Promise<void> {
  if (transactionActive) {
    throw new Error("Another mixer operation is already in progress.");
  }
  transactionActive = true;
  let resumeWrites: (() => void) | null = null;
  let failed = false;
  let failure: unknown;

  try {
    resumeWrites = await pauseLatestWrites();
    await cancelCoreQueries();
    try {
      await action();
    } catch (error) {
      failed = true;
      failure = error;
    }

    try {
      await syncCoreState();
    } catch (error) {
      if (!failed) {
        failed = true;
        failure = error;
      }
    }

    if (failed) {
      throw failure;
    }
  } finally {
    resumeWrites?.();
    transactionActive = false;
  }
}
