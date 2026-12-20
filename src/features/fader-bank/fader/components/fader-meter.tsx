import { AppTooltip } from "@/components/ui/app-tooltip";
import { useSampledValue } from "../../../meter/hooks/use-sampled-value";
import { useState } from "react";
import {
  clamp01,
  defaultClipDb,
  defaultWarnDb,
  getZoneForDb,
  toDb,
} from "../../../meter/utils/utils";

export type FaderMeterSegment = {
  key: string;
  label: string;
  threshold?: number;
  tone?: "ok" | "warn" | "clip";
};

export const levelMeterSegments: FaderMeterSegment[] = [
  { key: "gate", label: "Gate", tone: "clip" },
  { key: "minus-60", label: "-60", threshold: -60, tone: "ok" },
  { key: "minus-30", label: "-30", threshold: -30, tone: "ok" },
  { key: "minus-18", label: "-18", threshold: -18, tone: "ok" },
  { key: "minus-12", label: "-12", threshold: -12, tone: "warn" },
  { key: "minus-6", label: "-6", threshold: -6, tone: "warn" },
  { key: "comp", label: "COMP", tone: "warn" },
  { key: "clip", label: "CLIP", threshold: defaultClipDb, tone: "clip" },
];

const toneFill: Record<NonNullable<FaderMeterSegment["tone"]>, string> = {
  ok: "#6ddc7e",
  warn: "#f0a930",
  clip: "#ef4444",
};

const toneGlow: Record<NonNullable<FaderMeterSegment["tone"]>, string> = {
  ok: "rgba(109,220,126,0.45)",
  warn: "rgba(240,169,48,0.45)",
  clip: "rgba(239,68,68,0.55)",
};

const toneDim: Record<NonNullable<FaderMeterSegment["tone"]>, string> = {
  ok: "rgba(109,220,126,0.16)",
  warn: "rgba(240,169,48,0.16)",
  clip: "rgba(239,68,68,0.2)",
};

type FaderMeterProps = {
  peak: number;
  rms: number;
  muted?: boolean;
  gateReducing?: boolean;
  compressorReducing?: boolean;
  className?: string;
  density?: "regular" | "compact";
  showLabels?: boolean;
  includeNonLevelSegments?: boolean;
  showTooltip?: boolean;
  tooltipOnlyOnHover?: boolean;
  onHoverChange?: (hovered: boolean) => void;
};

export function FaderMeter({
  peak,
  rms,
  muted = false,
  gateReducing = false,
  compressorReducing = false,
  className,
  density = "regular",
  showLabels = true,
  includeNonLevelSegments = true,
  showTooltip = true,
  tooltipOnlyOnHover = false,
  onHoverChange,
}: FaderMeterProps) {
  const activeSegments = includeNonLevelSegments
    ? levelMeterSegments
    : levelMeterSegments.filter((segment) => typeof segment.threshold === "number");
  const level = Math.max(rms, peak);
  const levelDb = toDb(clamp01(level));
  const rmsDb = toDb(clamp01(rms));
  const sampledRmsDb = useSampledValue(rmsDb, 150);
  const tooltipZone = getZoneForDb(sampledRmsDb, defaultWarnDb, defaultClipDb);
  const tooltipColor = toneFill[tooltipZone];
  const gapClass = density === "compact" ? "gap-0" : "gap-1.5";
  const meterWrapClassName = [
    "mx-auto flex w-full min-w-0 items-stretch justify-center",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  const pillLaneClassName = [
    "shrink-0 flex flex-col-reverse py-2 px-1 bg-zinc-950/85 rounded-lg shadow-[inset_0_2px_4px_rgba(255,255,255,0.05),inset_0_-6px_12px_rgba(0,0,0,0.7),inset_1px_0_0_rgba(0,0,0,0.45),inset_-1px_0_0_rgba(0,0,0,0.45)]",
    gapClass,
  ]
    .filter(Boolean)
    .join(" ");
  const labelColumnClassName = [
    "ml-1 shrink-0 flex flex-col-reverse py-2 max-[1024px]:hidden",
    gapClass,
  ]
    .filter(Boolean)
    .join(" ");
  const segmentRowClassName =
    density === "compact" ? "flex h-2 items-center" : "flex h-2.5 items-center";
  const pillClassName =
    density === "compact"
      ? "flex-none h-1.5 w-[14px] rounded-none border border-white/10 transition-[background-color,box-shadow] duration-[40ms]"
      : "flex-none h-2 w-[18px] rounded-full transition-[background-color,box-shadow] duration-[40ms]";
  const tooltipContent = (
    <span style={{ color: tooltipColor }}>{sampledRmsDb.toFixed(1)} dBFS</span>
  );
  const [isHovered, setIsHovered] = useState(false);
  const setHoverState = (next: boolean) => {
    setIsHovered(next);
    onHoverChange?.(next);
  };

  const segmentVisuals = activeSegments.map((segment) => {
    const tone = segment.tone ?? "ok";
    const isComp = segment.key === "comp";
    const isGate = segment.key === "gate";
    const isLit = isGate
      ? gateReducing
      : isComp
        ? compressorReducing
        : typeof segment.threshold === "number" && levelDb > segment.threshold;
    const baseFillColor = isComp ? "#c2410c" : isGate ? "#ef4444" : toneFill[tone];
    const baseDimColor = isComp
      ? "rgba(194,65,12,0.2)"
      : isGate
        ? "rgba(239,68,68,0.2)"
        : toneDim[tone];
    const baseGlowColor = isComp
      ? "rgba(194,65,12,0.55)"
      : isGate
        ? "rgba(239,68,68,0.55)"
        : toneGlow[tone];
    const fillColor = muted
      ? isLit
        ? "#6b7280"
        : "#374151"
      : isLit
        ? baseFillColor
        : baseDimColor;
    const glowColor = isLit && !muted ? baseGlowColor : "transparent";

    return {
      segment,
      pillStyle: {
        backgroundColor: fillColor,
        boxShadow: glowColor === "transparent" ? undefined : `0 0 6px ${glowColor}`,
      },
    };
  });

  const meterBody = (
    <div className={meterWrapClassName}>
      <div className={pillLaneClassName}>
        {segmentVisuals.map(({ segment, pillStyle }) => (
          <div key={segment.key} className={`${segmentRowClassName} justify-center`}>
            <div className={pillClassName} style={pillStyle} />
          </div>
        ))}
      </div>
      {showLabels ? (
        <div className={labelColumnClassName}>
          {segmentVisuals.map(({ segment }) => (
            <div key={segment.key} className={segmentRowClassName}>
              <span className="text-right text-[0.50rem] font-semibold leading-none tracking-[0.08em] text-ink-muted">
                {segment.label}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );

  if (!showTooltip) {
    return meterBody;
  }

  const tooltip = (
    <AppTooltip
      content={tooltipContent}
      delay={tooltipOnlyOnHover ? 0 : 120}
      closeDelay={80}
      isOpen={tooltipOnlyOnHover ? isHovered : undefined}
    >
      {meterBody}
    </AppTooltip>
  );

  if (!tooltipOnlyOnHover) {
    return tooltip;
  }

  return (
    <div onPointerEnter={() => setHoverState(true)} onPointerLeave={() => setHoverState(false)}>
      {tooltip}
    </div>
  );
}
