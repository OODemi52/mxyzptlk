import { useEffect, useRef, useState } from "react";
import { subscribeTicker } from "../utils/shared-ticker";

type Source = number | (() => number);

const read = (source: Source) => (typeof source === "function" ? source() : source);

export function useSampledValue(value: Source, intervalMs = 150) {
  const [sampled, setSampled] = useState(() => read(value));
  const latestRef = useRef(value);
  const enabled = Number.isFinite(intervalMs) && intervalMs > 0;

  useEffect(() => {
    latestRef.current = value;
  }, [value]);

  useEffect(() => {
    if (!enabled) return;
    return subscribeTicker(intervalMs, () => {
      setSampled(read(latestRef.current));
    });
  }, [enabled, intervalMs]);

  return enabled ? sampled : read(value);
}
