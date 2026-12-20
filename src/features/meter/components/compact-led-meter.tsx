import { AppTooltip } from "@/components/ui/app-tooltip";
import { MeterLedStack } from "./meter-led-stack";
import type { MeterPalette } from "../types/meter";
import { useSampledValue } from "../hooks/use-sampled-value";
import { useState } from "react";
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
} from "../utils/utils";

type CompactLedMeterProps = {
  peak: number;
  rms: number;
  muted?: boolean;
  ledCount?: number;
  minDb?: number;
  maxDb?: number;
  warnDb?: number;
  clipDb?: number;
  rowSize?: number;
  ledWidth?: number;
  ledBorderColor?: string;
  direction?: "up" | "down";
  palette?: Partial<MeterPalette>;
  showTooltip?: boolean;
  tooltipSampleMs?: number;
  tooltipOnlyOnHover?: boolean;
};

const DEFAULT_LED_COUNT = 12;
const DEFAULT_ROW_SIZE = 6;
const DEFAULT_LED_WIDTH = 14;
const DEFAULT_BORDER_COLOR = "rgba(255,255,255,0.08)";
const quantizeDb = (db: number, step: number, min: number, max: number) => {
  if (step <= 0) {
    return Math.max(min, Math.min(max, db));
  }
  const clamped = Math.max(min, Math.min(max, db));
  return Math.round(clamped / step) * step;
};

export function CompactLedMeter({
  peak,
  rms,
  muted = false,
  ledCount = DEFAULT_LED_COUNT,
  minDb: min = minDb,
  maxDb: max = maxDb,
  warnDb = defaultWarnDb,
  clipDb = defaultClipDb,
  rowSize = DEFAULT_ROW_SIZE,
  ledWidth = DEFAULT_LED_WIDTH,
  ledBorderColor = DEFAULT_BORDER_COLOR,
  direction = "up",
  palette,
  showTooltip = true,
  tooltipSampleMs = 150,
  tooltipOnlyOnHover = true,
}: CompactLedMeterProps) {
  const level = Math.max(rms, peak);
  const levelDb = toDb(clamp01(level), min, max);
  const peakDb = toDb(clamp01(peak), min, max);
  const rmsDb = toDb(clamp01(rms), min, max);
  const stepDb = (max - min) / Math.max(1, ledCount);
  const levelDbQuantized = quantizeDb(levelDb, stepDb, min, max);
  const peakDbQuantized = quantizeDb(peakDb, stepDb, min, max);
  const litCount = dbToLitCount(levelDbQuantized, ledCount, min, max);
  const peakIndex =
    peak <= 0 ? -1 : dbToIndex(peakDbQuantized, ledCount, min, max);
  const sampledRmsDb = useSampledValue(rmsDb, tooltipSampleMs);
  const tooltipZone = getZoneForDb(sampledRmsDb, warnDb, clipDb);
  const tooltipColor = defaultPalette[tooltipZone].fill;
  const [isHovered, setIsHovered] = useState(false);

  const meter = (
    <MeterLedStack
      ledCount={ledCount}
      litCount={litCount}
      peakIndex={peakIndex}
      muted={muted}
      density="compact"
      gap={0}
      rowSize={rowSize}
      ledWidth={ledWidth}
      ledRadius={0}
      direction={direction}
      minDb={min}
      maxDb={max}
      warnDb={warnDb}
      clipDb={clipDb}
      ledBorderWidth={1}
      ledBorderColor={ledBorderColor}
      palette={palette}
    />
  );

  if (!showTooltip) {
    return meter;
  }

  const tooltip = (
    <AppTooltip
      content={
        <span style={{ color: tooltipColor }}>
          {sampledRmsDb.toFixed(1)} dB
        </span>
      }
      delay={tooltipOnlyOnHover ? 0 : 120}
      closeDelay={80}
      isOpen={tooltipOnlyOnHover ? isHovered : undefined}
    >
      {meter}
    </AppTooltip>
  );

  if (!tooltipOnlyOnHover) {
    return tooltip;
  }

  return (
    <div
      onPointerEnter={() => setIsHovered(true)}
      onPointerLeave={() => setIsHovered(false)}
    >
      {tooltip}
    </div>
  );
}
