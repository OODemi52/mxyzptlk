export const bankSize = 8;

export const getBankCount = (total: number, size = bankSize) =>
  Math.max(1, Math.ceil(total / size));

// Store the eight-strip index even when two neighboring banks share the screen.
// Opening and closing the wider view should never change the current bank.
export function bankWindow(total: number, index: number, expanded: boolean) {
  const stride = expanded ? 2 : 1;
  const size = bankSize * stride;
  const storedIndex = Math.min(Math.max(0, index), getBankCount(total) - 1);
  const page = Math.floor(storedIndex / stride);
  const start = page * size;
  return {
    storedIndex,
    bankIndex: page,
    bankSize: size,
    bankCount: getBankCount(total, size),
    visibleIndices: Array.from({ length: Math.min(size, total - start) }, (_, i) => start + i),
    storedPage: (next: number) => (page === next ? storedIndex : next * stride),
  };
}
