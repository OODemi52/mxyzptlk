import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";

import { fetchEngineState } from "@/services/api/engine";
import { fetchSignalSnapshot } from "@/services/api/signal";
import { useEngineStore } from "../stores/engine-store";

const SIGNAL_POLL_INTERVAL_MS = 50;
const SIGNAL_ERROR_LOG_INTERVAL_MS = 5_000;
const isDocumentVisible = () => document.visibilityState !== "hidden";

export function useEngineSync() {
  const setState = useEngineStore((store) => store.setState);
  const setSignal = useEngineStore((store) => store.setSignal);

  const { data, isLoading, error } = useQuery({
    queryKey: ["engine-state"],
    queryFn: fetchEngineState,
  });
  useEffect(() => {
    if (data) {
      setState(data);
    }
  }, [data, setState]);

  useEffect(() => {
    let active = true;
    let inFlight = false;
    let pollAfterFlight = false;
    let timeoutId: number | null = null;
    let lastErrorLogAt = 0;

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
        const snapshot = await fetchSignalSnapshot();
        if (active && isDocumentVisible()) {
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
      if (document.visibilityState === "hidden") {
        pollAfterFlight = false;
        return;
      }
      if (inFlight) {
        pollAfterFlight = true;
      } else {
        void pollSignal();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    void pollSignal();

    return () => {
      active = false;
      clearNextPoll();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [setSignal]);

  return { isLoading, error };
}
