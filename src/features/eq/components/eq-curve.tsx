import { useMemo } from "react";
import type { EqBandSnapshot } from "@/features/engine/types";
import { useEngineStore } from "@/features/engine/stores/engine-store";
import { curvePath, responseGrid } from "../response";
import { BAND_COLORS } from "../constants";

export function EqCurve({ bands, selected }: { bands: EqBandSnapshot[]; selected?: number }) {
  const rate = useEngineStore((s) => s.state?.configuration.sample_rate ?? 48000);
  const grid = useMemo(() => responseGrid(rate), [rate]);
  const total = useMemo(() => curvePath(grid.combined(bands)), [bands, grid]);
  const individual = useMemo(
    () => bands.map((b) => (b.enabled ? curvePath(grid.values(b)) : null)),
    [grid, bands],
  );
  return (
    <svg className="eq-curve" aria-hidden="true" viewBox="0 0 320 100" preserveAspectRatio="none">
      {individual.map(
        (path, index) =>
          path && (
            <g key={index} fill={BAND_COLORS[index]}>
              <path d={path + "L320 50H0Z"} opacity={selected === index ? 0.3 : 0.14} />
              {selected === index && (
                <path
                  d={path}
                  stroke={BAND_COLORS[index]}
                  opacity=".86"
                  strokeDasharray="4 4"
                  fill="none"
                />
              )}
            </g>
          ),
      )}
      <path
        d={total}
        fill="none"
        stroke="#fff1c2"
        strokeWidth={selected !== undefined ? "2.1" : "1.6"}
        strokeLinejoin="round"
      />
    </svg>
  );
}
