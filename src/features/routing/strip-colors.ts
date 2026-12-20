import type { StripColor } from "./types";

export type StripColorTokens = {
  accent: string;
  tint: string;
  border: string;
  glow: string;
};

export const STRIP_COLOR_ORDER: StripColor[] = [
  "Slate",
  "Red",
  "Green",
  "Yellow",
  "Blue",
  "Purple",
  "Cyan",
  "White",
];

const STRIP_COLOR_TOKENS: Record<StripColor, StripColorTokens> = {
  Slate: {
    accent: "#94a3b8",
    tint: "rgba(148,163,184,0.18)",
    border: "rgba(148,163,184,0.55)",
    glow: "rgba(148,163,184,0.45)",
  },
  Red: {
    accent: "#ef4444",
    tint: "rgba(239,68,68,0.18)",
    border: "rgba(239,68,68,0.55)",
    glow: "rgba(239,68,68,0.45)",
  },
  Green: {
    accent: "#22c55e",
    tint: "rgba(34,197,94,0.18)",
    border: "rgba(34,197,94,0.55)",
    glow: "rgba(34,197,94,0.45)",
  },
  Yellow: {
    accent: "#fbbf24",
    tint: "rgba(251,191,36,0.18)",
    border: "rgba(251,191,36,0.55)",
    glow: "rgba(251,191,36,0.45)",
  },
  Blue: {
    accent: "#3b82f6",
    tint: "rgba(59,130,246,0.18)",
    border: "rgba(59,130,246,0.55)",
    glow: "rgba(59,130,246,0.45)",
  },
  Purple: {
    accent: "#a855f7",
    tint: "rgba(168,85,247,0.18)",
    border: "rgba(168,85,247,0.55)",
    glow: "rgba(168,85,247,0.45)",
  },
  Cyan: {
    accent: "#06b6d4",
    tint: "rgba(6,182,212,0.18)",
    border: "rgba(6,182,212,0.55)",
    glow: "rgba(6,182,212,0.45)",
  },
  White: {
    accent: "#e5e7eb",
    tint: "rgba(229,231,235,0.18)",
    border: "rgba(229,231,235,0.55)",
    glow: "rgba(229,231,235,0.45)",
  },
};

export function getStripColorTokens(color: StripColor): StripColorTokens {
  return STRIP_COLOR_TOKENS[color];
}
