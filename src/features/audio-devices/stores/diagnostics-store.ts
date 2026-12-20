import { create } from "zustand";
import type { AudioIoStateSnapshot } from "@/features/engine/types";
import { initialDiagnostics, observeDiagnostics, type DiagnosticsState } from "../diagnostics";

// One in-memory timeline across screen changes. All readings come from the
// same device watcher or explicit status reads. No extra poller or log file.
export const useDiagnosticsStore = create<DiagnosticsState>(() => initialDiagnostics);

export function acceptAudioSnapshot(sample: AudioIoStateSnapshot) {
  const current = useDiagnosticsStore.getState();
  const next = observeDiagnostics(current, sample, Date.now());
  if (next !== current) useDiagnosticsStore.setState(next, true);
  return next.sample ?? sample;
}
