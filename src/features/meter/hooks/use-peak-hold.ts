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
  const meter = useRef({ peak: peakIndex, held: peakIndex, holdUntil: 0 });

  useEffect(() => {
    const state = meter.current;
    state.peak = peakIndex;
    if (peakIndex >= state.held) state.holdUntil = performance.now() + holdMs;
    if (peakIndex > state.held) {
      state.held = peakIndex;
      setHeldIndex(peakIndex);
    }
  }, [peakIndex, holdMs]);

  useEffect(() => {
    if (!Number.isFinite(decayStepsPerSecond) || decayStepsPerSecond <= 0) return;
    return subscribeTicker(1000 / decayStepsPerSecond, () => {
      const state = meter.current;
      const now = performance.now();
      if (state.held <= state.peak) {
        // Renew the hold during sustained tones without scheduling a render.
        state.holdUntil = now + holdMs;
      } else if (now >= state.holdUntil) {
        state.held -= 1;
        setHeldIndex(state.held);
      }
    });
  }, [decayStepsPerSecond, holdMs]);

  return Math.max(heldIndex, peakIndex);
}
