import { WarningCircleIcon } from "@phosphor-icons/react/dist/ssr";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { useEngineStore } from "@/features/engine/stores/engine-store";
import { needsMixSync, subscribeMixSync } from "@/services/latest-write";
import { retryMixSync } from "@/services/sync-core-state";
import { describeCommandError } from "../stores/command-status-store";

export function MixSyncNotice() {
  const stale = useSyncExternalStore(subscribeMixSync, needsMixSync);
  return stale ? <RefreshControls /> : null;
}

function RefreshControls() {
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(false);
  const retry = useCallback(async () => {
    if (active.current) return;
    active.current = true;
    setRetrying(true);
    try {
      await retryMixSync();
    } catch (reason) {
      setError(describeCommandError(reason));
    } finally {
      active.current = false;
      setRetrying(false);
    }
  }, []);

  useEffect(() => {
    // Allow failed control writes to leave the queue before the first read.
    const first = window.setTimeout(retry, 100);
    const timer = window.setInterval(retry, 4_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [retry]);

  const detail = "Edits are paused while the mix refreshes. You can still mute or stop audio.";
  return (
    <div role="alert" className="notice failure shrink-0" data-keep-bank>
      <WarningCircleIcon size={15} weight="fill" />
      <span className="truncate" title={error ? detail + " " + error : detail}>
        Mix out of date · edits paused
      </span>
      <button type="button" onClick={() => useEngineStore.getState().setMasterMute(true)}>
        Mute Main
      </button>
      <button
        type="button"
        disabled={retrying}
        onClick={() => void retry()}
        aria-label="Retry mix refresh"
      >
        {retrying ? "Retrying…" : "Retry"}
      </button>
    </div>
  );
}
