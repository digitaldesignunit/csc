// Which markers of the snapshot rail to show when only some fit (no React here: unit tested).
/**
 * Which markers to show when `slots` of them fit: the required ones (first,
 * last, on screen, current) first, then the ones nearest the one on screen. Each
 * gap between shown markers costs one slot (the "+N" marker).
 */
export function pickVisible(total: number, required: number[], focus: number, slots: number): Set<number> {
  const all = Array.from({ length: total }, (_, index) => index)
  if (slots >= total) return new Set(all)
  const picked = new Set<number>(required.filter((index) => index >= 0 && index < total))
  const gaps = (set: Set<number>) => {
    let count = 0
    for (let index = 0; index < total; index += 1) {
      if (!set.has(index) && (index === 0 || set.has(index - 1))) count += 1
    }
    return count
  }
  const byDistance = all.filter((index) => !picked.has(index))
    .sort((a, b) => Math.abs(a - focus) - Math.abs(b - focus) || b - a)
  for (const index of byDistance) {
    const next = new Set(picked).add(index)
    if (next.size + gaps(next) <= slots) picked.add(index)
  }
  return picked
}

