import type { EqBandSnapshot } from "@/features/engine/types";

export type EqTarget =
  | { kind: "channel"; index: number; bands: EqBandSnapshot[] }
  | { kind: "bus"; index: number; bands: EqBandSnapshot[] };
