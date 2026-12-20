import { useSampledValue } from "../hooks/use-sampled-value";
import { defaultClipDb, defaultPalette, defaultWarnDb, getZoneForDb } from "../utils/utils";

type MeterReadoutProps = {
  rmsDb: number | (() => number);
  warnDb?: number;
  clipDb?: number;
  sampleMs?: number;
  unit?: "dB" | "dBFS";
};

// The tooltip mounts this component on demand. Closed meters have no readout
// subscription, and the sampling tick never re-renders a meter or its controls.
export function MeterReadout({
  rmsDb,
  warnDb = defaultWarnDb,
  clipDb = defaultClipDb,
  sampleMs = 150,
  unit = "dBFS",
}: MeterReadoutProps) {
  const db = useSampledValue(rmsDb, sampleMs);
  const zone = getZoneForDb(db, warnDb, clipDb);
  return (
    <span style={{ color: defaultPalette[zone].fill }}>
      {db.toFixed(1)} {unit}
    </span>
  );
}
