import { useCallback, useEffect, useRef, useState } from "react";

import {
  acknowledgeUiRecovery,
  reportUiReady,
} from "@/services/api/ui-recovery";
import type { UiRecoveryDiagnostics } from "@/types/ui-recovery";

export function useUiRecovery(isReady: boolean) {
  const reportedRef = useRef(false);
  const mountedRef = useRef(true);
  const handshakePendingRef = useRef(false);
  const [diagnostics, setDiagnostics] =
    useState<UiRecoveryDiagnostics | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handshake = useCallback(async () => {
    if (handshakePendingRef.current) {
      return;
    }
    handshakePendingRef.current = true;
    reportedRef.current = true;
    try {
      const next = await reportUiReady();
      if (mountedRef.current) {
        setDiagnostics(next);
        setError(null);
      }
    } catch (reason) {
      if (mountedRef.current) {
        setError(String(reason));
        reportedRef.current = false;
      }
    } finally {
      handshakePendingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!isReady || reportedRef.current) {
      return;
    }
    void handshake();
  }, [handshake, isReady]);

  const dismiss = useCallback(async () => {
    try {
      const next = await acknowledgeUiRecovery();
      if (mountedRef.current) {
        setDiagnostics(next);
        setError(null);
      }
    } catch (reason) {
      if (mountedRef.current) {
        setError(String(reason));
      }
    }
  }, []);

  return { diagnostics, error, dismiss, retry: handshake };
}
