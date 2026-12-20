type WriteJob = {
  run: () => Promise<void>;
  onError: (error: unknown) => void | Promise<void>;
};

type WriteQueue = {
  pending: WriteJob | null;
};

const queues = new Map<string, WriteQueue>();
const discreteWrites = new Map<string, WriteJob[]>();
const idleWaiters = new Set<() => void>();
let pauseDepth = 0;
let revision = 0;
const mixChanges = new Set<() => void>();
let refreshRequired = false;
let safetyRevision = 0;
const syncListeners = new Set<() => void>();

export function subscribeMixChanges(cancel: () => void) {
  mixChanges.add(cancel);
  return () => {
    mixChanges.delete(cancel);
  };
}

// Menus and typed edits capture the mix they were opened on.
export function mixRevision() {
  return revision;
}

// A short transaction owns the mixer. A failed read leaves ordinary edits
// blocked until a complete refresh, but it must never disable Stop or Mute.
export function isMixChanging(): boolean {
  return pauseDepth > 0;
}

export function needsMixSync(): boolean {
  return refreshRequired;
}

export function subscribeMixSync(listener: () => void) {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
}

export function setMixSyncRequired(required: boolean) {
  if (refreshRequired === required) return;
  refreshRequired = required;
  revision += 1;
  mixChanges.forEach((cancel) => cancel());
  syncListeners.forEach((listener) => listener());
}

export function areWritesPaused(): boolean {
  return isMixChanging() || needsMixSync();
}

function isIdle(): boolean {
  return queues.size === 0 && discreteWrites.size === 0;
}

function notifyIdle(): void {
  if (!isIdle()) {
    return;
  }
  idleWaiters.forEach((resolve) => resolve());
  idleWaiters.clear();
}

function waitForIdle(): Promise<void> {
  if (isIdle()) {
    return Promise.resolve();
  }
  return new Promise((resolve) => idleWaiters.add(resolve));
}

// Retrying reads must leave Mute and transport controls accessible. Discard
// this read if a command starts while the snapshots are in flight.
export async function beginMixRecovery() {
  await waitForIdle();
  const mix = revision;
  const safety = safetyRevision;
  return () =>
    refreshRequired &&
    !isMixChanging() &&
    revision === mix &&
    safetyRevision === safety &&
    discreteWrites.size === 0;
}

async function drain(key: string, first: WriteJob): Promise<void> {
  let current: WriteJob | null = first;
  while (current) {
    try {
      await current.run();
    } catch (error) {
      // A failed write invalidates the queued value too. Drop it, then let the
      // owner replace optimistic state with one authoritative backend read.
      const queue = queues.get(key);
      if (queue) {
        queue.pending = null;
      }
      try {
        await current.onError(error);
      } catch (recoveryError) {
        console.error("Could not recover from a control write failure", recoveryError);
      }
      // A new gesture can arrive while the recovery read is pending. Do not
      // delete that new job along with the failed gesture's stale pending job.
    }

    const queue: WriteQueue | undefined = queues.get(key);
    current = queue?.pending ?? null;
    if (queue) {
      queue.pending = null;
    }
  }

  queues.delete(key);
  notifyIdle();
}

async function drainDiscrete(key: string, first: WriteJob): Promise<void> {
  let current: WriteJob | undefined = first;
  while (current) {
    try {
      await current.run();
    } catch (error) {
      try {
        await current.onError(error);
      } catch (recoveryError) {
        console.error("Could not recover from a control write failure", recoveryError);
      }
    }
    current = discreteWrites.get(key)?.shift();
  }
  discreteWrites.delete(key);
  notifyIdle();
}

/** Track discrete changes, without coalescing away intermediate actions. */
export function runWrite(
  key: string,
  run: () => Promise<void>,
  onError: (error: unknown) => void | Promise<void>,
  { muteWhenStale = false }: { muteWhenStale?: boolean } = {},
): void {
  if (isMixChanging()) return;
  if (needsMixSync()) {
    if (!muteWhenStale) return;
    safetyRevision += 1;
  }
  const job = { run, onError };
  const queue = discreteWrites.get(key);
  if (queue) {
    queue.push(job);
    return;
  }
  // Independent controls must not wait for a slow linking refresh or recovery
  // read. Only discrete changes to the same control group are serialized.
  discreteWrites.set(key, []);
  void drainDiscrete(key, job);
}

export async function pauseLatestWrites(): Promise<() => void> {
  revision += 1;
  pauseDepth += 1;
  mixChanges.forEach((cancel) => cancel());
  await waitForIdle();

  let resumed = false;
  return () => {
    if (resumed) {
      return;
    }
    resumed = true;
    pauseDepth = Math.max(0, pauseDepth - 1);
  };
}

export function writeLatest(
  key: string,
  run: () => Promise<void>,
  onError: (error: unknown) => void | Promise<void>,
  { runWhilePaused = false }: { runWhilePaused?: boolean } = {},
): void {
  // Mixer changes made while a profile transaction owns the barrier are
  // intentionally dropped. The transaction replaces optimistic UI with an
  // authoritative read before it releases the barrier.
  if (areWritesPaused() && !runWhilePaused) {
    return;
  }
  const job = { run, onError };
  const queue = queues.get(key);
  if (queue) {
    queue.pending = job;
    return;
  }

  queues.set(key, { pending: null });
  void drain(key, job);
}
