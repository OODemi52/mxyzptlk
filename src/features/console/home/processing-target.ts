import type { EngineStateSnapshot } from "@/features/engine/types";
import type { SignalSnapshot } from "@/features/meter/types/meter";
import type { SelectionTarget } from "@/features/selection/stores/selection-store";

export type ProcessingTarget = Exclude<SelectionTarget, { kind: "master" }> | null;

export function getProcessingTarget(selection: SelectionTarget): ProcessingTarget {
  return selection.kind === "master" || !Number.isInteger(selection.index) || selection.index < 0
    ? null
    : selection;
}

export function getProcessingStrip(state: EngineStateSnapshot | null, target: ProcessingTarget) {
  if (!target) return null;
  return (target.kind === "channel" ? state?.channels[target.index] : state?.buses[target.index]) ?? null;
}

export function getProcessingReduction(
  signal: SignalSnapshot | null,
  target: ProcessingTarget,
  kind: "compressor" | "expander",
  channelActive: boolean,
): number {
  if (!target || (target.kind === "channel" && !channelActive)) return 0;
  return (target.kind === "channel" ? signal?.[kind].channels[target.index] : signal?.[kind].buses[target.index]) ?? 0;
}

export function getProcessingMeter(
  state: EngineStateSnapshot | null,
  signal: SignalSnapshot | null,
  target: ProcessingTarget,
  channelActive: boolean,
) {
  const strip = getProcessingStrip(state, target);
  const active = !!strip && !!target && (target.kind === "bus" || channelActive);
  const reading = !active || !target ? null
    : target.kind === "channel" ? signal?.levels.channels[target.index] : signal?.levels.buses[target.index];
  return {
    active,
    muted: strip?.muted ?? false,
    peak: reading?.peak ?? 0,
    rms: reading?.rms ?? 0,
    label: target?.kind === "bus" ? "Out" : "Pre Fdr",
  };
}

export function getOutputMeter(
  state: EngineStateSnapshot | null,
  signal: SignalSnapshot | null,
  target: ProcessingTarget,
  channelActive: boolean,
) {
  const strip = getProcessingStrip(state, target);
  const active = !!strip && !!target && (target.kind === "bus" || channelActive);
  const reading = !active || !target ? null
    : target.kind === "channel" ? signal?.levels.post_fader_channels[target.index] : signal?.levels.buses[target.index];
  return {
    active,
    muted: strip?.muted ?? false,
    gainDb: strip?.gain_db ?? 0,
    peak: reading?.peak ?? 0,
    rms: reading?.rms ?? 0,
  };
}
