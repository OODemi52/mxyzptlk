import type { CSSProperties } from "react";
import { memo, useMemo } from "react";
import {
  defaultClipDb,
  defaultPalette,
  defaultWarnDb,
  getZoneForDb,
  indexToDb,
  maxDb,
  minDb,
} from "../utils/utils";
import type { MeterPalette } from "../types/meter";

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
  const rowCount = Math.max(0, ledCount + offsetStart + offsetEnd);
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

  const resolvedRadius = ledRadius ?? radius;

  // The scale and palette rarely change. Cache each row's three appearances
  // so a moving level only swaps the elements whose lights actually changed.
  const rows = useMemo(() => {
    const colors = mergePalette(palette);
    const rowStyle: CSSProperties = {
      flex: rowSize === undefined ? 1 : "0 0 auto",
      height: rowSize,
      width: ledWidth,
      alignSelf: ledWidth === undefined ? undefined : "center",
      borderRadius: resolvedRadius,
      border:
        ledBorderWidth && ledBorderWidth > 0
          ? `${ledBorderWidth}px solid ${ledBorderColor ?? "rgba(255,255,255,0.08)"}`
          : undefined,
    };
    return Array.from({ length: rowCount }, (_, rowIndex) => {
      const index = rowIndex - offsetStart;
      const lamp = (backgroundColor: string, glow?: string, peak?: string) => (
        <div
          key={rowIndex}
          className="meter-lamp p-0"
          data-glow={glow ? "" : undefined}
          data-peak={peak ? "" : undefined}
          style={{
            ...rowStyle,
            backgroundColor,
            color: glow,
            outline: peak && `1px solid ${peak}`,
          }}
        />
      );
      const unlit = lamp(colors.unlit);
      if (index < 0 || index >= ledCount) return { index, unlit, lit: unlit, peak: unlit };

      const zone = getZoneForDb(indexToDb(index, ledCount, min, max), warnDb, clipDb);
      const fill = muted ? colors.muted : colors[zone].fill;
      const glow = muted ? undefined : colors[zone].glow;
      const outline = muted ? "rgba(255,255,255,0.35)" : fill;
      return { index, unlit, lit: lamp(fill, glow), peak: lamp(fill, glow, outline) };
    });
  }, [
    palette,
    muted,
    rowSize,
    ledWidth,
    resolvedRadius,
    ledBorderWidth,
    ledBorderColor,
    rowCount,
    offsetStart,
    ledCount,
    min,
    max,
    warnDb,
    clipDb,
  ]);

  return (
    <div className={["bg-transparent p-0", className].filter(Boolean).join(" ")} style={stackStyle}>
      {rows.map((row) =>
        row.index === peakIndex ? row.peak : row.index < litCount ? row.lit : row.unlit,
      )}
    </div>
  );
}

export const MeterLedStack = memo(MeterLedStackBase);
