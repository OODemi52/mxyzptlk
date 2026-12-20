import { defaultClipDb, defaultWarnDb, normalizeDb, toDb } from "@/features/meter/utils/utils";
import { useSampledValue } from "@/features/meter/hooks/use-sampled-value";
import type { LevelReading } from "@/features/meter/types/meter";

export function LevelBar({
  label,
  reading,
  muted = false,
  peakOnly = false,
}: {
  label: string;
  reading: LevelReading;
  muted?: boolean;
  peakOnly?: boolean;
}) {
  const peak = useSampledValue(reading.peak, 150);
  const peakDb = toDb(peak);
  const db = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
  const value = db > -120 ? db.toFixed(1) : "−∞";
  return (
    <div
      className="level-bar"
      data-muted={muted}
      title={peakOnly ? "Peak before digital trim" : "RMS bar with peak marker"}
    >
      <span>{label}</span>
      <div className="level-lane" aria-hidden="true">
        <div
          style={{
            clipPath: `inset(0 ${100 - 100 * normalizeDb(toDb(peakOnly ? reading.peak : reading.rms))}% 0 0)`,
          }}
        />
        {reading.peak > 0 && <i style={{ left: `${normalizeDb(toDb(reading.peak)) * 100}%` }} />}
      </div>
      <span
        className={
          peakDb >= defaultClipDb
            ? "text-red-300"
            : peakDb >= defaultWarnDb
              ? "text-amber-300"
              : "text-ink"
        }
      >
        {value} <small>dBFS</small>
      </span>
    </div>
  );
}
