import type { CSSProperties } from "react";
import { maxDb, minDb, normalizeDb } from "../utils/utils";
import { MeterLabel, MeterExtraLabel } from "../types/meter";

type MeterLabelsProps = {
  ledCount: number;
  labels: MeterLabel[];
  offsetStart?: number;
  offsetEnd?: number;
  minDb?: number;
  maxDb?: number;
  snapToLed?: boolean;
  side?: "left" | "right";
  gap?: number;
  rowSize?: number | string;
  padding?: number;
  className?: string;
  style?: CSSProperties;
  extraLabels?: MeterExtraLabel[];
};

export function MeterLabels({
  ledCount,
  labels,
  offsetStart = 0,
  offsetEnd = 0,
  minDb: min = minDb,
  maxDb: max = maxDb,
  snapToLed = true,
  side = "left",
  gap = 4,
  rowSize,
  padding = 0,
  className,
  style,
  extraLabels = [],
}: MeterLabelsProps) {
  const totalRows = Math.max(0, ledCount + offsetStart + offsetEnd);
  const labelByRow = new Map<number, string>();

  labels.forEach(({ db, label }) => {
    const ratio = normalizeDb(db, min, max);
    const rawIndex = ratio * (ledCount - 1);
    const index = snapToLed
      ? Math.round(rawIndex)
      : Math.max(0, Math.min(ledCount - 1, Math.floor(rawIndex)));
    const row = index + offsetStart;
    if (!labelByRow.has(row)) {
      labelByRow.set(row, label);
    }
  });

  extraLabels.forEach(({ row, label }) => {
    labelByRow.set(row, label);
  });

  const hasFixedRowSize =
    typeof rowSize === "number" || typeof rowSize === "string";
  const rowSizeValue = typeof rowSize === "number" ? `${rowSize}px` : rowSize;
  const intrinsicHeight = hasFixedRowSize
    ? `calc((${rowSizeValue}) * ${totalRows} + ${gap}px * ${Math.max(
        0,
        totalRows - 1,
      )} + ${padding * 2}px)`
    : undefined;
  const containerStyle: CSSProperties = {
    display: "flex",
    flexDirection: "column-reverse",
    gap,
    height: intrinsicHeight ?? "100%",
    textAlign: side === "left" ? "right" : "left",
    padding,
    ...style,
  };

  const rows = Array.from({ length: totalRows }, (_, rowIndex) => {
    const label = labelByRow.get(rowIndex) ?? "";
    const labelStyle: CSSProperties = {
      opacity: label ? 1 : 0,
      whiteSpace: "nowrap",
    };

    return (
      <div
        key={`meter-label-${rowIndex}`}
        className="bg-transparent p-0"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: side === "left" ? "flex-end" : "flex-start",
          flex: hasFixedRowSize ? "0 0 auto" : 1,
          height: hasFixedRowSize ? rowSize : undefined,
          background: "transparent",
        }}
      >
        <span
          className="text-[0.55rem] font-semibold tracking-[0.08em] text-ink-muted"
          style={labelStyle}
        >
          {label || "0"}
        </span>
      </div>
    );
  });

  return (
    <div
      className={["bg-transparent p-0", className].filter(Boolean).join(" ")}
      style={containerStyle}
    >
      {rows}
    </div>
  );
}
