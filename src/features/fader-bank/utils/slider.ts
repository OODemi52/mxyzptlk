export const normalizeSliderValue = (value: number | number[]) =>
  Array.isArray(value) ? value[0] : value;

// Divide each labeled interval evenly. The 5 dB intervals near unity
// need a midpoint instead of ticks crowding the -5 dB mark.
const LABELS = [-60, -50, -40, -30, -20, -10, -5, 0, 6, 12];

const ticks = LABELS.flatMap((db, index) => {
  const span = (LABELS[index + 1] ?? db) - db;
  const steps = Math.max(1, Math.floor(span / 2));
  return Array.from({ length: steps }, (_, i) => ({
    db: db + (i * span) / steps,
    major: i === 0,
  }));
});

export function getFaderScale(min: number, max: number) {
  if (max <= min) return [];
  return ticks
    .filter(({ db }) => db >= min && db <= max)
    .map(({ db, major }) => ({
      db,
      major,
      percent: (100 * (db - min)) / (max - min),
    }));
}
