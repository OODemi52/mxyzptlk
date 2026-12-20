import { useEffect, useRef, useState } from "react";
import { subscribeTicker } from "../utils/shared-ticker";

export function useSampledValue(value: number, intervalMs = 150) {
  const [sampled, setSampled] = useState(value);
  const latestRef = useRef(value);

  useEffect(() => {
    latestRef.current = value;
  }, [value]);

  useEffect(() => {
    if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
      return undefined;
    }

    return subscribeTicker(intervalMs, () => {
      setSampled(latestRef.current);
    });
  }, [intervalMs]);

  return !Number.isFinite(intervalMs) || intervalMs <= 0 ? value : sampled;
}
