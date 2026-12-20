import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import { fetchEngineState } from "@/services/api/engine";
import { fetchSignalSnapshot } from "@/services/api/signal";
import { useEngineStore } from "../stores/engine-store";

const SIGNAL_POLL_INTERVAL_MS = 50;
const SIGNAL_DEADLINE_MS = 2000;
const SIGNAL_ERROR_LOG_INTERVAL_MS = 5_000;
const isDocumentVisible = () => document.visibilityState !== "hidden";

export function useEngineSync() {
  const setState = useEngineStore((store) => store.setState);
  const setSignal = useEngineStore((store) => store.setSignal);

  const { data, isLoading, error } = useQuery({
    queryKey: ["engine-state"],
    queryFn: fetchEngineState,
    staleTime: Infinity,
  });
  useEffect(() => {
    // Bootstrap only. A delayed query effect must never replay a cached
    // snapshot over a newer control edit or a transaction's fresh read.
    if (data && !useEngineStore.getState().state) {
      setState(data);
    }
  }, [data, setState]);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    let pollAfterFlight = false;
    let timeoutId: number | null = null;
    let lastErrorLogAt = 0;
    let lastSignal = performance.now();
    let deadline: number | undefined;
    // One low-frequency watchdog, independent of the display refresh rate.
    // Rejected or stalled reads must never leave a frozen level marked live.
    const checkSignal = () => {
      if (!active || !isDocumentVisible()) return;
      const remaining = SIGNAL_DEADLINE_MS - (performance.now() - lastSignal);
      if (remaining <= 0 && !useEngineStore.getState().signalStale) {
        useEngineStore.setState({ signal: null, signalStale: true });
      }
      deadline = window.setTimeout(
        checkSignal,
        remaining > 0 ? Math.ceil(remaining) : SIGNAL_DEADLINE_MS,
      );
    };

    const clearNextPoll = () => {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
    };

    const schedulePoll = (delay: number) => {
      clearNextPoll();
      if (!active || !isDocumentVisible()) {
        return;
      }
      timeoutId = window.setTimeout(() => {
        timeoutId = null;
        void pollSignal();
      }, delay);
    };

    const pollSignal = async () => {
      if (!active || inFlight || !isDocumentVisible()) {
        return;
      }
      inFlight = true;
      try {
        const started = performance.now();
        const snapshot = await fetchSignalSnapshot();
        if (
          active &&
          isDocumentVisible() &&
          snapshot &&
          performance.now() - started < SIGNAL_DEADLINE_MS
        ) {
          lastSignal = performance.now();
          setSignal(snapshot);
        }
      } catch (error) {
        const now = Date.now();
        if (now - lastErrorLogAt >= SIGNAL_ERROR_LOG_INTERVAL_MS) {
          console.warn("Signal snapshot unavailable", error);
          lastErrorLogAt = now;
        }
      } finally {
        inFlight = false;
        if (pollAfterFlight) {
          pollAfterFlight = false;
          schedulePoll(0);
        } else {
          schedulePoll(SIGNAL_POLL_INTERVAL_MS);
        }
      }
    };

    const handleVisibilityChange = () => {
      clearNextPoll();
      window.clearTimeout(deadline);
      if (document.visibilityState === "hidden") {
        pollAfterFlight = false;
        return;
      }
      lastSignal = performance.now();
      checkSignal();
      if (inFlight) {
        pollAfterFlight = true;
      } else {
        void pollSignal();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    checkSignal();
    void pollSignal();

    return () => {
      active = false;
      window.clearTimeout(deadline);
      clearNextPoll();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [setSignal]);

  return { isLoading, error };
}
