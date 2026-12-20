// Key names are the stable values stored by the mixer. Keep the original
// eight swatches intact so older shows still look familiar.
const ACCENTS = {
  Red: "#ef4444",
  Coral: "#ff8271",
  Orange: "#fc842f",
  Yellow: "#fbbf24",
  Lemon: "#f4f35e",
  Lime: "#a4db32",
  Green: "#22c55e",
  Mint: "#71efaf",
  Teal: "#18b59b",
  Cyan: "#06b6d4",
  Sky: "#7dd3fc",
  Blue: "#3b82f6",
  Indigo: "#8285ff",
  Purple: "#a855f7",
  Lilac: "#d1aeff",
  Magenta: "#e85be4",
  Pink: "#ffa4cd",
  Rose: "#fb467e",
  Copper: "#c8875b",
  Sand: "#efd4a6",
  Sage: "#a9c591",
  Slate: "#94a3b8",
  Silver: "#bfc3cc",
  White: "#e5e7eb",
} as const;

export type StripColor = keyof typeof ACCENTS;

export type StripColorTokens = {
  accent: string;
  tint: string;
  border: string;
  glow: string;
};

export const STRIP_COLOR_ORDER = Object.keys(ACCENTS) as StripColor[];

const COLORS = Object.fromEntries(
  STRIP_COLOR_ORDER.map((color) => {
    const accent = ACCENTS[color];
    const rgb = Number.parseInt(accent.slice(1), 16);
    const channels = `${rgb >> 16},${(rgb >> 8) & 255},${rgb & 255}`;
    return [
      color,
      {
        accent,
        tint: `rgba(${channels},0.18)`,
        border: `rgba(${channels},0.55)`,
        glow: `rgba(${channels},0.45)`,
      },
    ];
  }),
) as Record<StripColor, StripColorTokens>;

export function getStripColorTokens(color: StripColor): StripColorTokens {
  return COLORS[color] ?? COLORS.Slate;
}
