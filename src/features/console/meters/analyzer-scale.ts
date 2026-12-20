// The same log-spaced band edges as the audio engine's 1,024-point analyzer.
// The labels are nominal band centers, not individual tone measurements.
export const analyzerBands = 48;
export function analyzerScale(sampleRate: number) {
  const minimum = 20;
  const maximum = Math.max(minimum + 1, Math.min(22_000, sampleRate / 2 - 1));
  const range = Math.log(maximum / minimum);
  return {
    maximum,
    position: (hz: number) => Math.log(hz / minimum) / range,
    center: (band: number) => minimum * Math.exp(((band + 0.5) / analyzerBands) * range),
  };
}
