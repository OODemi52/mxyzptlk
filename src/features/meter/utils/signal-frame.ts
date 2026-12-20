import { useEngineStore } from "@/features/engine/stores/engine-store";
import type { SignalSnapshot } from "../types/meter";

/** Schedule a single paint from the latest shared snapshot. A signal update
 * can arrive between animation frames, so never queue a second frame. */
export function observeSignal(draw: (signal: SignalSnapshot | null) => void) {
  let frame = 0;
  function paint() {
    frame = 0;
    if (!document.hidden) draw(useEngineStore.getState().signal);
  }
  function schedule() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(paint);
  }
  const unsubscribe = useEngineStore.subscribe((next, previous) => {
    if (next.signal !== previous.signal) schedule();
  });
  document.addEventListener("visibilitychange", schedule);
  schedule();
  return () => {
    document.removeEventListener("visibilitychange", schedule);
    unsubscribe();
    cancelAnimationFrame(frame);
  };
}
