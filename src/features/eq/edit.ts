import { useEngineStore } from "@/features/engine/stores/engine-store";
import type { EqBandSnapshot } from "@/features/engine/types";
import type { EqTarget } from "./types";
import {
  EQ_MIN_GAIN,
  EQ_MAX_GAIN,
  EQ_MIN_Q,
  EQ_MAX_Q,
  hasGain,
  hasQ,
  frequencyRange,
} from "./response";

// Compare with the latest optimistic snapshot, even during a burst of pointer events.
export function editBand(target: EqTarget, i: number, patch: Partial<EqBandSnapshot>) {
  const s = useEngineStore.getState();
  const ch = target.kind === "channel";
  const index = target.index;
  const band = (ch ? s.state?.channels : s.state?.buses)?.[index]?.eq_bands[i];
  if (!band) return;
  const { enabled, band_type, frequency_hz, gain_db, q } = patch;
  if (band_type !== undefined && band_type !== band.band_type)
    (ch ? s.setChannelEqBandType : s.setBusEqBandType)(index, i, band_type);
  if (frequency_hz !== undefined && Number.isFinite(frequency_hz)) {
    const [min, max] = frequencyRange(i);
    const hz = Math.max(min, Math.min(max, Math.round(frequency_hz)));
    if (hz !== band.frequency_hz)
      (ch ? s.setChannelEqBandFrequencyHz : s.setBusEqBandFrequencyHz)(index, i, hz);
  }
  if (gain_db !== undefined && Number.isFinite(gain_db) && hasGain(band.band_type)) {
    const db = Math.max(EQ_MIN_GAIN, Math.min(EQ_MAX_GAIN, Math.round(gain_db * 10) / 10));
    if (db !== band.gain_db) (ch ? s.setChannelEqBandGainDb : s.setBusEqBandGainDb)(index, i, db);
  }
  if (q !== undefined && Number.isFinite(q) && hasQ(band.band_type)) {
    const width = Math.min(EQ_MAX_Q, Math.max(EQ_MIN_Q, Math.round(q * 100) / 100));
    if (width !== band.q) (ch ? s.setChannelEqBandQ : s.setBusEqBandQ)(index, i, width);
  }
  if (enabled !== undefined && enabled !== band.enabled)
    (ch ? s.setChannelEqBandEnabled : s.setBusEqBandEnabled)(index, i, enabled);
}
