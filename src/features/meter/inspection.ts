import type { SelectionTarget } from "@/features/selection/stores/selection-store";

type MeterTarget = SelectionTarget | { kind: "input"; index: number };

export function meterColumn(x: number, width: number, gap: number, count: number) {
  if (count < 1 || width <= 0) return 0;
  const column = Math.floor(((x + gap / 2) * count) / (width + gap));
  return Math.min(count - 1, Math.max(0, column));
}

/** Resolve the exact column under a click, or the keyboard inspection cursor. */
export function getMeterTarget(element: Element, clientX?: number): MeterTarget | null {
  const meter = element.closest<HTMLElement>("[data-meter-kind]");
  if (!meter) return null;
  const kind = meter.dataset.meterKind;
  if (kind === "master") return { kind };
  if (kind !== "channel" && kind !== "bus" && kind !== "input") return null;
  const count = Number(meter.getAttribute("aria-valuemax"));
  if (!Number.isInteger(count) || count < 1) return null;
  if (clientX === undefined) {
    const index = Number(meter.getAttribute("aria-valuenow")) - 1;
    return Number.isInteger(index) && index >= 0 && index < count ? { kind, index } : null;
  }
  const bounds = meter.getBoundingClientRect();
  const gap = parseFloat(getComputedStyle(meter.parentElement!).columnGap) || 0;
  return { kind, index: meterColumn(clientX - bounds.left, bounds.width, gap, count) };
}

export const CLEAR_METER_PEAKS = "mixer-clear-peaks";

export function clearMeterPeaks(element: Element) {
  element.closest("[data-meter-kind]")?.dispatchEvent(new Event(CLEAR_METER_PEAKS));
}
