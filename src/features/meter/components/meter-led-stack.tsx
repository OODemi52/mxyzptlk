import type { CSSProperties } from "react";
import { memo } from "react";
import {
  defaultClipDb,
  defaultPalette,
  defaultWarnDb,
  getZoneForDb,
  indexToDb,
  maxDb,
  minDb,
} from "../utils/utils";
import { MeterPalette, MeterZone } from "../types/meter";

type MeterLedStackProps = {
  ledCount: number;
  litCount: number;
  peakIndex: number;
  muted?: boolean;
  density?: "regular" | "compact";
  direction?: "up" | "down";
  minDb?: number;
  maxDb?: number;
  warnDb?: number;
  clipDb?: number;
  offsetStart?: number;
  offsetEnd?: number;
  gap?: number;
  rowSize?: number | string;
  ledWidth?: number | string;
  ledRadius?: number;
  ledBorderColor?: string;
  ledBorderWidth?: number;
  padding?: number;
  className?: string;
  style?: CSSProperties;
  palette?: Partial<MeterPalette>;
};

const densityDefaults = (density: "regular" | "compact") => ({
  gap: density === "compact" ? 0 : 4,
  radius: density === "compact" ? 2 : 4,
});

const mergePalette = (palette?: Partial<MeterPalette>): MeterPalette => ({
  ok: palette?.ok ?? defaultPalette.ok,
  warn: palette?.warn ?? defaultPalette.warn,
  clip: palette?.clip ?? defaultPalette.clip,
  muted: palette?.muted ?? defaultPalette.muted,
  unlit: palette?.unlit ?? defaultPalette.unlit,
});

function MeterLedStackBase({
  ledCount,
  litCount,
  peakIndex,
  muted = false,
  density = "regular",
  direction = "up",
  minDb: min = minDb,
  maxDb: max = maxDb,
  warnDb = defaultWarnDb,
  clipDb = defaultClipDb,
  offsetStart = 0,
  offsetEnd = 0,
  gap,
  rowSize,
  ledWidth,
  ledRadius,
  ledBorderColor,
  ledBorderWidth,
  padding = 0,
  className,
  style,
  palette,
}: MeterLedStackProps) {
  const { gap: defaultGap, radius } = densityDefaults(density);
  const rowGap = typeof gap === "number" ? gap : defaultGap;
  const colors = mergePalette(palette);
  const totalRows = Math.max(0, ledCount + offsetStart + offsetEnd);

  const rowCount = totalRows;
  const intrinsicHeight =
    typeof rowSize === "number"
      ? rowSize * rowCount + rowGap * Math.max(0, rowCount - 1) + padding * 2
      : undefined;
  const stackStyle: CSSProperties = {
    display: "flex",
    flexDirection: direction === "down" ? "column" : "column-reverse",
    gap: rowGap,
    height: intrinsicHeight ?? "100%",
    padding,
    boxSizing: "border-box",
    ...style,
  };

  const resolvedRadius = typeof ledRadius === "number" ? ledRadius : radius;
  const rows = Array.from({ length: totalRows }, (_, rowIndex) => {
    const meterIndex = rowIndex - offsetStart;
    const isMeterRow = meterIndex >= 0 && meterIndex < ledCount;
    const isLit = isMeterRow && meterIndex < litCount;
    const isPeak = isMeterRow && meterIndex === peakIndex;
    const zone: MeterZone = isMeterRow
      ? getZoneForDb(indexToDb(meterIndex, ledCount, min, max), warnDb, clipDb)
      : "ok";
    const zoneColors = colors[zone];
    const baseFill = isLit
      ? muted
        ? colors.muted
        : zoneColors.fill
      : colors.unlit;
    const fillColor = isPeak
      ? muted
        ? colors.muted
        : zoneColors.fill
      : baseFill;
    const glow =
      !muted && (isLit || isPeak) ? `0 0 6px ${zoneColors.glow}` : "";
    const peakOutline = isPeak
      ? muted
        ? "0 0 0 1px rgba(255,255,255,0.35)"
        : `0 0 0 1px ${zoneColors.fill}`
      : "";
    const boxShadow = [peakOutline, glow].filter(Boolean).join(", ") || "none";

    const hasFixedRowSize =
      typeof rowSize === "number" || typeof rowSize === "string";
    const hasFixedWidth =
      typeof ledWidth === "number" || typeof ledWidth === "string";

    const resolvedBorderWidth =
      typeof ledBorderWidth === "number" && ledBorderWidth > 0
        ? ledBorderWidth
        : 0;
    const resolvedBorderColor =
      resolvedBorderWidth > 0
        ? (ledBorderColor ?? "rgba(255,255,255,0.08)")
        : "transparent";

    return (
      <div
        key={`meter-led-${rowIndex}`}
        className="p-0"
        style={{
          flex: hasFixedRowSize ? "0 0 auto" : 1,
          height: hasFixedRowSize ? rowSize : undefined,
          width: hasFixedWidth ? ledWidth : undefined,
          alignSelf: hasFixedWidth ? "center" : undefined,
          borderRadius: resolvedRadius,
          border:
            resolvedBorderWidth > 0
              ? `${resolvedBorderWidth}px solid ${resolvedBorderColor}`
              : undefined,
          transition: "box-shadow 40ms linear, background-color 40ms linear",
          backgroundColor: fillColor,
          boxShadow,
        }}
      />
    );
  });

  return (
    <div
      className={["bg-transparent p-0", className].filter(Boolean).join(" ")}
      style={stackStyle}
    >
      {rows}
    </div>
  );
}

const areLedStackPropsEqual = (
  prev: MeterLedStackProps,
  next: MeterLedStackProps,
) => {
  return (
    prev.ledCount === next.ledCount &&
    prev.litCount === next.litCount &&
    prev.peakIndex === next.peakIndex &&
    prev.muted === next.muted &&
    prev.density === next.density &&
    prev.direction === next.direction &&
    prev.minDb === next.minDb &&
    prev.maxDb === next.maxDb &&
    prev.warnDb === next.warnDb &&
    prev.clipDb === next.clipDb &&
    prev.offsetStart === next.offsetStart &&
    prev.offsetEnd === next.offsetEnd &&
    prev.gap === next.gap &&
    prev.rowSize === next.rowSize &&
    prev.ledWidth === next.ledWidth &&
    prev.ledRadius === next.ledRadius &&
    prev.ledBorderColor === next.ledBorderColor &&
    prev.ledBorderWidth === next.ledBorderWidth &&
    prev.padding === next.padding &&
    prev.className === next.className &&
    prev.style === next.style &&
    prev.palette === next.palette
  );
};

export const MeterLedStack = memo(MeterLedStackBase, areLedStackPropsEqual);
