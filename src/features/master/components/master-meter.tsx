import { AppTooltip } from "@/components/ui/app-tooltip";
import type { CSSProperties } from "react";
import { MeterLedStack } from "../../meter/components/meter-led-stack";
import { usePeakHold } from "../../meter/hooks/use-peak-hold";
import { useSampledValue } from "../../meter/hooks/use-sampled-value";
import type { LevelReading } from "../../meter/types/meter";
import {
  clamp01,
  dbToIndex,
  dbToLitCount,
  defaultClipDb,
  defaultPalette,
  defaultWarnDb,
  getZoneForDb,
  maxDb,
  minDb,
  toDb,
} from "../../meter/utils/utils";

type MasterMeterStackProps = {
  reading: LevelReading;
  muted: boolean;
  className?: string;
  style?: CSSProperties;
  ledCount: number;
  density: "regular" | "compact";
  gap: number;
  rowSize?: number | string;
  ledWidth?: number | string;
  minDb: number;
  maxDb: number;
  warnDb: number;
  clipDb: number;
  holdMs: number;
  decayStepsPerSecond: number;
  padding: number;
  ledRadius: number;
  showTooltip: boolean;
  tooltipSampleMs: number;
};

type MasterMeterProps = {
  left?: LevelReading;
  right?: LevelReading;
  peak?: number;
  rms?: number;
  muted?: boolean;
  stereo?: boolean;
  showChannelLabels?: boolean;
  leftLabel?: string;
  rightLabel?: string;
  wrapperClassName?: string;
  wrapperStyle?: CSSProperties;
  className?: string;
  ledCount?: number;
  density?: "regular" | "compact";
  gap?: number;
  rowSize?: number | string;
  ledWidth?: number | string;
  minDb?: number;
  maxDb?: number;
  warnDb?: number;
  clipDb?: number;
  holdMs?: number;
  decayStepsPerSecond?: number;
  padding?: number;
  ledRadius?: number;
  style?: CSSProperties;
  showTooltip?: boolean;
  tooltipSampleMs?: number;
};

function MasterMeterStack({
  reading,
  muted,
  className,
  style,
  ledCount,
  density,
  gap,
  rowSize,
  ledWidth,
  minDb: min,
  maxDb: max,
  warnDb,
  clipDb,
  holdMs,
  decayStepsPerSecond,
  padding,
  ledRadius,
  showTooltip,
  tooltipSampleMs,
}: MasterMeterStackProps) {
  const rmsDb = toDb(clamp01(reading.rms), min, max);
  const peakDb = toDb(clamp01(reading.peak), min, max);
  const litCount = dbToLitCount(rmsDb, ledCount, min, max);
  const peakIndex = reading.peak <= 0 ? -1 : dbToIndex(peakDb, ledCount, min, max);
  const heldPeakIndex = usePeakHold(peakIndex, {
    holdMs,
    decayStepsPerSecond,
  });
  const sampledRmsDb = useSampledValue(rmsDb, tooltipSampleMs);
  const tooltipZone = getZoneForDb(sampledRmsDb, warnDb, clipDb);
  const tooltipColor = defaultPalette[tooltipZone].fill;

  const meterElement = (
    <div
      className={className}
      style={{
        position: "relative",
        height: "100%",
        width: "100%",
        overflow: "hidden",
        borderRadius: 10,
        border: "1px solid rgba(255,255,255,0.08)",
        background: "rgba(10,10,12,0.8)",
        padding: "6px 4px",
        boxSizing: "border-box",
        ...style,
      }}
    >
      <MeterLedStack
        ledCount={ledCount}
        litCount={litCount}
        peakIndex={heldPeakIndex}
        muted={muted}
        density={density}
        gap={gap}
        rowSize={rowSize}
        ledWidth={ledWidth}
        minDb={min}
        maxDb={max}
        warnDb={warnDb}
        clipDb={clipDb}
        padding={padding}
        ledRadius={ledRadius}
      />
    </div>
  );

  if (!showTooltip) {
    return meterElement;
  }

  return (
    <AppTooltip
      content={<span style={{ color: tooltipColor }}>{sampledRmsDb.toFixed(1)} dBFS</span>}
      delay={120}
      closeDelay={80}
      triggerClassName="block h-full min-h-0 w-full"
    >
      {meterElement}
    </AppTooltip>
  );
}

export function MasterMeter({
  left,
  right,
  peak,
  rms,
  muted = false,
  stereo = false,
  showChannelLabels,
  leftLabel = "L",
  rightLabel = "R",
  wrapperClassName,
  wrapperStyle,
  className,
  ledCount = 40,
  density = "regular",
  gap = 2,
  rowSize,
  ledWidth,
  minDb: min = minDb,
  maxDb: max = maxDb,
  warnDb = defaultWarnDb,
  clipDb = defaultClipDb,
  holdMs = 500,
  decayStepsPerSecond = 12,
  padding = 4,
  ledRadius = 999,
  style,
  showTooltip = true,
  tooltipSampleMs = 150,
}: MasterMeterProps) {
  const fallbackPeak = peak ?? 0;
  const fallbackRms = rms ?? 0;
  const leftReading = left ?? { peak: fallbackPeak, rms: fallbackRms };
  const rightReading = right ?? leftReading;
  const showLabels = typeof showChannelLabels === "boolean" ? showChannelLabels : stereo;

  if (!stereo) {
    return (
      <MasterMeterStack
        reading={leftReading}
        muted={muted}
        className={className}
        style={style}
        ledCount={ledCount}
        density={density}
        gap={gap}
        rowSize={rowSize}
        ledWidth={ledWidth}
        minDb={min}
        maxDb={max}
        warnDb={warnDb}
        clipDb={clipDb}
        holdMs={holdMs}
        decayStepsPerSecond={decayStepsPerSecond}
        padding={padding}
        ledRadius={ledRadius}
        showTooltip={showTooltip}
        tooltipSampleMs={tooltipSampleMs}
      />
    );
  }

  return (
    <div
      className={["flex h-full min-h-0 items-stretch gap-2", wrapperClassName]
        .filter(Boolean)
        .join(" ")}
      style={wrapperStyle}
    >
      <div className="flex h-full min-h-0 flex-col items-center">
        <div className="min-h-0 w-full flex-1">
          <MasterMeterStack
            reading={leftReading}
            muted={muted}
            className={className}
            style={style}
            ledCount={ledCount}
            density={density}
            gap={gap}
            rowSize={rowSize}
            ledWidth={ledWidth}
            minDb={min}
            maxDb={max}
            warnDb={warnDb}
            clipDb={clipDb}
            holdMs={holdMs}
            decayStepsPerSecond={decayStepsPerSecond}
            padding={padding}
            ledRadius={ledRadius}
            showTooltip={showTooltip}
            tooltipSampleMs={tooltipSampleMs}
          />
        </div>
        {showLabels && (
          <span className="text-center text-[0.6rem] text-ink-muted">{leftLabel}</span>
        )}
      </div>
      <div className="flex h-full min-h-0 flex-col items-center">
        <div className="min-h-0 w-full flex-1">
          <MasterMeterStack
            reading={rightReading}
            muted={muted}
            className={className}
            style={style}
            ledCount={ledCount}
            density={density}
            gap={gap}
            rowSize={rowSize}
            ledWidth={ledWidth}
            minDb={min}
            maxDb={max}
            warnDb={warnDb}
            clipDb={clipDb}
            holdMs={holdMs}
            decayStepsPerSecond={decayStepsPerSecond}
            padding={padding}
            ledRadius={ledRadius}
            showTooltip={showTooltip}
            tooltipSampleMs={tooltipSampleMs}
          />
        </div>
        {showLabels && (
          <span className="text-center text-[0.6rem] text-ink-muted">{rightLabel}</span>
        )}
      </div>
    </div>
  );
}
