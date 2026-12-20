type Tick = () => void;

type Ticker = {
  intervalMs: number;
  subscribers: Set<Tick>;
  timeoutId: number | null;
  onVisibilityChange: () => void;
};

const tickers = new Map<number, Ticker>();

function clearTimer(ticker: Ticker): void {
  if (ticker.timeoutId !== null) {
    window.clearTimeout(ticker.timeoutId);
    ticker.timeoutId = null;
  }
}

function schedule(ticker: Ticker): void {
  if (
    ticker.timeoutId !== null ||
    ticker.subscribers.size === 0 ||
    document.visibilityState === "hidden"
  ) {
    return;
  }
  ticker.timeoutId = window.setTimeout(() => {
    ticker.timeoutId = null;
    try {
      ticker.subscribers.forEach((subscriber) => subscriber());
    } finally {
      schedule(ticker);
    }
  }, ticker.intervalMs);
}

export function subscribeTicker(intervalMs: number, subscriber: Tick) {
  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    throw new RangeError("Meter interval must be a positive, finite number.");
  }
  let ticker = tickers.get(intervalMs);
  if (!ticker) {
    const nextTicker: Ticker = {
      intervalMs,
      subscribers: new Set(),
      timeoutId: null,
      onVisibilityChange: () => {
        if (document.visibilityState === "hidden") {
          clearTimer(nextTicker);
        } else {
          try {
            nextTicker.subscribers.forEach((callback) => callback());
          } finally {
            schedule(nextTicker);
          }
        }
      },
    };
    ticker = nextTicker;
    tickers.set(intervalMs, ticker);
    document.addEventListener("visibilitychange", ticker.onVisibilityChange);
  }

  // Each subscription owns its listener, even if callers reuse a callback.
  const listener = () => subscriber();
  ticker.subscribers.add(listener);
  schedule(ticker);

  let subscribed = true;
  return () => {
    if (!subscribed) {
      return;
    }
    subscribed = false;
    ticker.subscribers.delete(listener);
    if (ticker.subscribers.size === 0) {
      clearTimer(ticker);
      document.removeEventListener(
        "visibilitychange",
        ticker.onVisibilityChange,
      );
      if (tickers.get(intervalMs) === ticker) {
        tickers.delete(intervalMs);
      }
    }
  };
}

// React Scan stays enabled for visual debugging. Dispose our own timer roots
// during development reloads so old modules cannot retain mounted subscribers.
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    for (const ticker of tickers.values()) {
      clearTimer(ticker);
      document.removeEventListener("visibilitychange", ticker.onVisibilityChange);
      ticker.subscribers.clear();
    }
    tickers.clear();
  });
}
