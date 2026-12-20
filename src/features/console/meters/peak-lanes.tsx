import { useLayoutEffect, useRef } from "react";
import type { EffectKind } from "@/features/engine/types";
import { observeSignal } from "@/features/meter/utils/signal-frame";
import { normalizeDb, toDb } from "@/features/meter/utils/utils";

type Source = "program" | "monitor" | EffectKind;

/** Stereo engine peaks with an optional mono FX send bus for comparison. */
export function PeakLanes({
  source,
  bus,
  vertical = false,
}: {
  source: Source;
  bus?: number;
  vertical?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!root.current) return;
    const fills = root.current.querySelectorAll<HTMLElement>(".level-lane > div");
    const values = root.current.querySelectorAll<HTMLElement>(".lane-value");
    const last = new Int16Array(fills.length).fill(-1);
    function update(index: number, peak?: number) {
      const fraction = peak ? Math.round(100 * normalizeDb(toDb(peak))) : 0;
      if (last[index] !== fraction) {
        fills[index].style.clipPath = vertical
          ? "inset(" + (100 - fraction) + "% 0 0 0)"
          : "inset(0 " + (100 - fraction) + "% 0 0)";
        last[index] = fraction;
      }
      if (vertical) return;
      const value = peak === undefined ? "—" : peak > 0 ? (20 * Math.log10(peak)).toFixed(1) : "−∞";
      if (values[index].textContent !== value) values[index].textContent = value;
    }
    return observeSignal((signal) => {
      const details = signal?.details;
      const peaks =
        source === "program" || source === "monitor"
          ? details?.kind === "io" && details[source]
          : details?.kind === "fx" && details[source];
      const offset = bus === undefined ? 0 : 1;
      if (bus !== undefined) update(0, signal?.levels.buses[bus]?.peak);
      update(offset, peaks ? peaks[0] : undefined);
      update(offset + 1, peaks ? peaks[1] : undefined);
    });
  }, [source, bus, vertical]);

  const labels =
    bus === undefined ? ["L", "R"] : vertical ? ["In", "L", "R"] : ["Bus", "Wet L", "Wet R"];
  return (
    <div
      ref={root}
      className="peak-lanes"
      data-vertical={vertical}
      aria-label="Peak levels in dBFS"
    >
      {labels.map((label) => (
        <div className="peak-lane" key={label}>
          <span>{label}</span>
          <div className="level-lane">
            <div />
          </div>
          {!vertical && <span className="lane-value">—</span>}
          {!vertical && <small>dBFS</small>}
        </div>
      ))}
    </div>
  );
}
