// Sends are stored as linear gain in Rust. Controls use dB like the channel
// faders; the bottom position is silence rather than a small residual send.
export const SEND_MIN_DB = -60;

export function sendLevelToDb(level: number): number {
  if (!Number.isFinite(level) || level <= 0) {
    return SEND_MIN_DB;
  }
  return Math.max(SEND_MIN_DB, 20 * Math.log10(level));
}

export function sendDbToLevel(db: number, maxGain: number): number {
  if (!Number.isFinite(db) || db <= SEND_MIN_DB || !Number.isFinite(maxGain)) {
    return 0;
  }
  return Math.min(Math.max(0, maxGain), Math.pow(10, db / 20));
}

export function formatSendLevel(level: number): string {
  if (!Number.isFinite(level) || level <= 0) {
    return "−∞ dB";
  }
  // Keep imported levels below the slider's travel readable as their actual
  // gain; a very quiet nonzero send must not be labelled as silence.
  const db = 20 * Math.log10(level);
  return `${db > 0 ? "+" : ""}${db.toFixed(1)} dB`;
}
