import { useEffect, useRef, useState } from "react";
import { subscribeTicker } from "../utils/shared-ticker";

interface PeakHoldOptions {
  holdMs?: number;
  decayStepsPerSecond?: number;
}

export function usePeakHold(
  peakIndex: number,
  { holdMs = 500, decayStepsPerSecond = 12 }: PeakHoldOptions = {},
) {
  const [heldIndex, setHeldIndex] = useState(peakIndex);
  const holdUntilRef = useRef(0);
  const peakRef = useRef(peakIndex);

  useEffect(() => {
    peakRef.current = peakIndex;
    setHeldIndex((prev) => {
      if (peakIndex > prev) {
        holdUntilRef.current = performance.now() + holdMs;
        return peakIndex;
      }
      return prev;
    });
  }, [peakIndex, holdMs]);

  useEffect(() => {
    if (!Number.isFinite(decayStepsPerSecond) || decayStepsPerSecond <= 0) {
      return undefined;
    }

    const stepMs = 1000 / decayStepsPerSecond;
    return subscribeTicker(stepMs, () => {
      const now = performance.now();
      const currentPeak = peakRef.current;
      setHeldIndex((prev) => {
        if (prev <= currentPeak) {
          // Renew while the peak is sustained, not only when it first rises.
          holdUntilRef.current = now + holdMs;
          return currentPeak;
        }
        if (now < holdUntilRef.current) {
          return prev;
        }
        const next = prev - 1;
        return next < currentPeak ? currentPeak : next;
      });
    });
  }, [decayStepsPerSecond, holdMs]);

  return heldIndex;
}
