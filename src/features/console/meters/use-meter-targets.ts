import { useEffect } from "react";
import { useEqUiStore } from "@/features/eq/stores/eq-ui-store";
import { useSelectionStore } from "@/features/selection/stores/selection-store";
import { useCommandStatusStore } from "@/features/status/stores/command-status-store";
import { setMeterView, setRtaTarget } from "@/services/api/engine";
import { writeLatest } from "@/services/latest-write";
import { useConsoleStore } from "../stores/console-store";
import { analyzerTarget, meterView } from "./targets";

function updateDisplay(key: string, write: () => Promise<void>, reset: () => Promise<void>) {
  writeLatest(
    key,
    write,
    async (error) => {
      console.warn("Could not update " + key, error);
      useCommandStatusStore.getState().show("Metering unavailable. Check the audio engine.");
      await reset();
    },
    { runWhilePaused: true },
  );
}

const stopAnalyzer = () => setRtaTarget("none");
const stopMeters = () => setMeterView("off");

/** One owner for the engine's optional taps. Release them when the console
 * is covered, unmounted, or minimized, even when an IPC call is in flight. */
export function useMeterTargets() {
  const eqAnalyzer = useEqUiStore((s) => s.analyzer);
  const selection = useSelectionStore((s) => s.selectedTarget);
  const target = useConsoleStore((s) => analyzerTarget(s, selection, eqAnalyzer));
  const view = useConsoleStore((s) => meterView(s, selection));
  const kind = target?.kind ?? "none";
  const index = target && target.kind !== "master" ? target.index : undefined;

  useEffect(() => {
    const refresh = () =>
      updateDisplay(
        "rta-target",
        document.hidden ? stopAnalyzer : () => setRtaTarget(kind, index),
        stopAnalyzer,
      );
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [kind, index]);

  useEffect(() => {
    const refresh = () =>
      updateDisplay(
        "meter-view",
        document.hidden ? stopMeters : () => setMeterView(view),
        stopMeters,
      );
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [view]);

  useEffect(
    () => () => {
      updateDisplay("rta-target", stopAnalyzer, stopAnalyzer);
      updateDisplay("meter-view", stopMeters, stopMeters);
    },
    [],
  );
}
