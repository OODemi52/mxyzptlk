import { MeterLedStack } from "@/features/meter/components/meter-led-stack";
import { dbToLitCount } from "@/features/meter/utils/utils";
import {
  GATE_GRAPH_MAX_DB,
  GATE_GRAPH_MIN_DB,
  GATE_REDUCTION_LED_COUNT,
  GATE_REDUCTION_MAX_DB,
  GATE_REDUCTION_PALETTE,
} from "@/features/console/home/constants";
import { cn } from "@/lib/cn";

function CompressorReductionMeter({
  reductionDb,
  overview,
}: {
  reductionDb: number;
  overview: boolean;
}) {
  const reduction = Math.min(Math.max(-reductionDb, 0), GATE_REDUCTION_MAX_DB);
  const litCount = dbToLitCount(reduction, GATE_REDUCTION_LED_COUNT, 0, GATE_REDUCTION_MAX_DB);
  const peakIndex = litCount > 0 ? litCount - 1 : -1;

  return (
    <div className={cn("flex h-full min-h-0 flex-col", overview ? "w-2" : "w-8 gap-2")}>
      <div
        className={cn(
          "flex min-h-0 flex-1",
          overview
            ? "bg-transparent"
            : "rounded-md border border-zinc-800/80 bg-zinc-950/85 p-1.5 shadow-inner shadow-zinc-950",
        )}
      >
        <MeterLedStack
          ledCount={GATE_REDUCTION_LED_COUNT}
          litCount={litCount}
          peakIndex={peakIndex}
          density="compact"
          direction="down"
          minDb={0}
          maxDb={GATE_REDUCTION_MAX_DB}
          warnDb={6}
          clipDb={12}
          gap={1}
          ledRadius={0}
          palette={GATE_REDUCTION_PALETTE}
          className="w-full"
        />
      </div>
    </div>
  );
}

export function CompressorTransferGraph({
  enabled,
  thresholdDb,
  ratio,
  kneeDb,
  makeupDb,
  signalDb,
  reductionDb,
  overview = false,
  onThreshold,
}: {
  enabled: boolean;
  thresholdDb: number;
  ratio: number;
  kneeDb: number;
  makeupDb: number;
  signalDb: number | null;
  reductionDb: number;
  overview?: boolean;
  onThreshold?: (value: number) => void;
}) {
  const padLeft = 16;
  const padRight = 12;
  const padTop = 12;
  const padBottom = 16;
  const width = 320;
  const height = 320;
  const innerWidth = width - padLeft - padRight;
  const innerHeight = height - padTop - padBottom;
  const ratioValue = Math.max(ratio, 1);
  const kneeWidth = Math.max(kneeDb, 0);
  const kneeHalf = kneeWidth / 2;
  const kneeStart = thresholdDb - kneeHalf;
  const kneeEnd = thresholdDb + kneeHalf;

  const toX = (db: number) =>
    padLeft + ((db - GATE_GRAPH_MIN_DB) / (GATE_GRAPH_MAX_DB - GATE_GRAPH_MIN_DB)) * innerWidth;
  const toY = (db: number) =>
    padTop + (1 - (db - GATE_GRAPH_MIN_DB) / (GATE_GRAPH_MAX_DB - GATE_GRAPH_MIN_DB)) * innerHeight;
  const transferDb = (inputDb: number) => {
    if (!enabled) {
      return inputDb;
    }

    let compressedDb = inputDb;

    if (kneeWidth <= 0) {
      if (inputDb > thresholdDb) {
        compressedDb = thresholdDb + (inputDb - thresholdDb) / ratioValue;
      }
    } else if (inputDb < kneeStart) {
      compressedDb = inputDb;
    } else if (inputDb > kneeEnd) {
      compressedDb = thresholdDb + (inputDb - thresholdDb) / ratioValue;
    } else {
      const delta = inputDb - kneeStart;
      compressedDb =
        inputDb + ((1 / ratioValue - 1) * delta * delta) / (2 * Math.max(kneeWidth, 0.001));
    }

    return compressedDb + makeupDb;
  };

  const graphPoints = Array.from({ length: 33 }, (_, index) => {
    const inputDb = GATE_GRAPH_MIN_DB + (index / 32) * (GATE_GRAPH_MAX_DB - GATE_GRAPH_MIN_DB);
    const outputDb = Math.max(GATE_GRAPH_MIN_DB, Math.min(GATE_GRAPH_MAX_DB, transferDb(inputDb)));
    return `${toX(inputDb)},${toY(outputDb)}`;
  }).join(" ");

  const clampedSignalDb = Math.max(
    GATE_GRAPH_MIN_DB,
    Math.min(GATE_GRAPH_MAX_DB, signalDb ?? GATE_GRAPH_MIN_DB),
  );
  const signalPointX = toX(clampedSignalDb);
  const signalPointY = toY(
    Math.max(GATE_GRAPH_MIN_DB, Math.min(GATE_GRAPH_MAX_DB, transferDb(clampedSignalDb))),
  );
  const thresholdX = toX(Math.max(GATE_GRAPH_MIN_DB, Math.min(GATE_GRAPH_MAX_DB, thresholdDb)));
  const kneeStartX = toX(Math.max(GATE_GRAPH_MIN_DB, Math.min(GATE_GRAPH_MAX_DB, kneeStart)));
  const kneeEndX = toX(Math.max(GATE_GRAPH_MIN_DB, Math.min(GATE_GRAPH_MAX_DB, kneeEnd)));
  const gridTicks = [-80, -60, -40, -20, 0];

  return (
    <div
      className={cn(
        "flex h-full min-h-0 flex-col rounded-xl border border-zinc-800/80 bg-zinc-950/80 shadow-inner shadow-zinc-950",
        overview ? "overview-plot" : "p-2",
      )}
    >
      <div className={cn("flex min-h-0 flex-1", overview ? "gap-0" : "gap-2")}>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col relative">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            className="transfer-plot min-h-0 w-full flex-1"
          >
            <rect
              x={padLeft}
              y={padTop}
              width={innerWidth}
              height={innerHeight}
              fill="rgba(255,255,255,0.02)"
              stroke="rgba(255,255,255,0.08)"
            />
            {gridTicks.map((tick) => (
              <g key={`compressor-grid-${tick}`}>
                <line
                  x1={toX(tick)}
                  y1={padTop}
                  x2={toX(tick)}
                  y2={padTop + innerHeight}
                  stroke="rgba(255,255,255,0.07)"
                  strokeDasharray="2 4"
                />
                <line
                  x1={padLeft}
                  y1={toY(tick)}
                  x2={padLeft + innerWidth}
                  y2={toY(tick)}
                  stroke="rgba(255,255,255,0.07)"
                  strokeDasharray="2 4"
                />
              </g>
            ))}
            {!overview && kneeWidth > 0 ? (
              <rect
                x={kneeStartX}
                y={padTop}
                width={Math.max(kneeEndX - kneeStartX, 0)}
                height={innerHeight}
                fill="rgba(240,169,48,0.08)"
              />
            ) : null}
            {!overview ? (
              <line
                x1={thresholdX}
                y1={padTop}
                x2={thresholdX}
                y2={padTop + innerHeight}
                stroke="rgba(240,169,48,0.6)"
                strokeDasharray="4 4"
              />
            ) : null}
            <polyline
              points={`${toX(GATE_GRAPH_MIN_DB)},${toY(GATE_GRAPH_MIN_DB)} ${toX(GATE_GRAPH_MAX_DB)},${toY(GATE_GRAPH_MAX_DB)}`}
              fill="none"
              stroke="rgba(255,255,255,0.15)"
              strokeWidth="1.5"
            />
            <polyline
              points={graphPoints}
              fill="none"
              stroke={enabled ? "#f0a930" : "rgba(255,255,255,0.28)"}
              strokeWidth="2"
            />
            {!overview && signalDb !== null ? (
              <rect
                x={signalPointX - 4}
                y={signalPointY - 4}
                width={8}
                height={8}
                fill="#f0a930"
                stroke="rgba(0,0,0,0.75)"
                strokeWidth="1"
              />
            ) : null}
          </svg>
          {onThreshold && (
            <input
              type="range"
              className="threshold-handle"
              aria-label="compressor graph threshold"
              aria-valuetext={thresholdDb.toFixed(1) + " dB"}
              title="Drag to adjust threshold"
              min={-60}
              max={0}
              step={0.1}
              value={thresholdDb}
              style={{
                left: "calc(" + (toX(-60) * 100) / width + "% - 7px)",
                right: "calc(" + (padRight * 100) / width + "% - 7px)",
              }}
              onChange={(e) => onThreshold(Number(e.target.value))}
            />
          )}
          {!overview && (
            <div className="transfer-axis">
              {gridTicks.map((tick) => (
                <span key={tick}>{tick}</span>
              ))}
            </div>
          )}
        </div>
        <CompressorReductionMeter reductionDb={reductionDb} overview={overview} />
      </div>
    </div>
  );
}
