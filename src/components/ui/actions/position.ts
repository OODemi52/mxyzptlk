export function menuPosition(
  x: number,
  y: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
) {
  const edge = 8;
  const place = (anchor: number, size: number, room: number) =>
    Math.max(
      edge,
      Math.min(anchor + size > room - edge ? anchor - size : anchor, room - edge - size),
    );
  return { left: place(x, width, viewportWidth), top: place(y, height, viewportHeight) };
}

export function nextMenuIndex(enabled: boolean[], current: number, key: string): number {
  const indices = enabled.map((on, i) => (on ? i : -1)).filter((i) => i >= 0);
  if (!indices.length) return -1;
  const at = indices.indexOf(current);
  if (key === "Home" || (at < 0 && key === "ArrowDown")) return indices[0];
  if (key === "End" || (at < 0 && key === "ArrowUp")) return indices[indices.length - 1];
  const delta = key === "ArrowDown" ? 1 : -1;
  return indices[(at + delta + indices.length) % indices.length];
}
