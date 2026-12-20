import type { Effects, EffectKind } from "@/features/engine/types";

// A guide to the time controls, separate from the live feed meter.
function trace(y: (t: number) => number) {
  return Array.from(
    { length: 241 },
    (_, i) => (i ? "L" : "M") + i * 2 + " " + y(i / 240).toFixed(2),
  ).join("");
}

export function EffectPlot({
  settings: p,
  compact = false,
}: {
  settings: Effects[EffectKind];
  compact?: boolean;
}) {
  let plot;
  let seconds = 4;
  let label;
  if ("decay_seconds" in p) {
    seconds = Math.ceil(p.decay_seconds * 1.2);
    label = "Decay guide";
    const envelope = (factor: number) =>
      trace((t) => 96 - 90 * Math.exp((-factor * t * seconds) / p.decay_seconds));
    const main = envelope(3.45);
    plot = (
      <>
        <path d={main + " L480 96H0Z"} fill="url(#fx-fill)" />
        <path d={main} className="fx-trace" />
        <path
          d={envelope(3.45 + 8 * p.damping)}
          className="fx-trace fx-secondary"
          strokeDasharray="4 3"
        />
        <path
          d={"M" + (480 * p.decay_seconds) / seconds + " 0v96"}
          stroke="var(--accent)"
          strokeDasharray="2 3"
        />
      </>
    );
  } else if ("time_ms" in p) {
    label = "Echo pattern";
    const bar = compact ? Math.min(10, p.time_ms * 0.05) : 3;
    plot = Array.from({ length: Math.floor(4000 / p.time_ms) }, (_, i) => {
      const level = 88 * Math.pow(p.feedback, i / 2);
      if (level < 1) return null;
      const x = (480 * (i + 1) * p.time_ms) / 4000;
      const width = (i % 2 ? -1 : 1) * p.width;
      const left = (level * (1 + width)) / 2;
      const right = (level * (1 - width)) / 2;
      return (
        <g key={i} transform={"translate(" + x + " 96)"}>
          <rect x={-bar - 0.5} y={-left} width={bar} height={left} rx="1" fill="var(--fx-a)" />
          <rect x="0" y={-right} width={bar} height={right} rx="1" fill="var(--fx-b)" />
        </g>
      );
    });
  } else {
    label = "Modulation";
    const wave = (t: number) => Math.sin(2 * Math.PI * p.rate_hz * seconds * t) * p.depth_ms * 7;
    plot = (
      <>
        <path className="fx-trace" d={trace((t) => 48 - wave(t))} />
        <path className="fx-trace fx-secondary" d={trace((t) => 48 + wave(t))} />
      </>
    );
  }
  return (
    <div className="fx-plot" role="img" aria-label={label + " over " + seconds + " seconds"}>
      {!compact && (
        <div className="fx-legend">
          <span>{label}</span>
          <span>
            <i />
            {"decay_seconds" in p ? "Full range" : "Left"}
          </span>
          <span>
            <i />
            {"decay_seconds" in p ? "Highs" : "Right"}
          </span>
        </div>
      )}
      <div className="relative min-h-0">
        <svg
          className="absolute inset-0"
          viewBox="0 0 480 96"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {"decay_seconds" in p && (
            <defs>
              <linearGradient id="fx-fill" x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="var(--fx-a)" stopOpacity=".42" />
                <stop offset="1" stopColor="var(--fx-a)" stopOpacity=".04" />
              </linearGradient>
            </defs>
          )}
          {plot}
        </svg>
      </div>
      {!compact && (
        <div className="fx-axis">
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i}>{(i * seconds) / 4} s</span>
          ))}
        </div>
      )}
    </div>
  );
}
