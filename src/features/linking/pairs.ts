export function getFixedPairPartner(
  index: number,
  total: number,
): number | null {
  if (index < 0 || index >= total) {
    return null;
  }

  const pairStart = index - (index % 2);
  const partner = pairStart === index ? pairStart + 1 : pairStart;
  return partner < total ? partner : null;
}

export function isLinkedAtIndex(
  links: boolean[] | null | undefined,
  index: number,
): boolean {
  return Boolean(links?.[index]);
}

export function getFixedPairLabel(index: number, total: number): string | null {
  const partner = getFixedPairPartner(index, total);
  if (partner === null) {
    return null;
  }

  const first = Math.min(index, partner) + 1;
  const second = Math.max(index, partner) + 1;
  return `${first}/${second}`;
}
