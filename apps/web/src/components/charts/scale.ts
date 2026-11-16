/** Approximate width of one character of 11px axis text, for collision checks. */
export const LABEL_CHAR_PX = 6.6;

/**
 * Clean round ticks (1, 2, 2.5, 5 × 10ⁿ) covering [min, max]: the smallest
 * such step that needs at most `target + 1` intervals.
 */
export function niceTicks(min: number, max: number, target = 4): number[] {
  if (min === max) {
    const pad = Math.abs(min) * 0.1 || 1;
    min -= pad;
    max += pad;
  }
  const magnitude = 10 ** Math.floor(Math.log10((max - min) / target));
  const eps = 1e-9;
  for (const m of [1, 2, 2.5, 5, 10, 20, 25, 50]) {
    const step = m * magnitude;
    const from = Math.floor(min / step + eps);
    const to = Math.ceil(max / step - eps);
    if (to - from <= target + 1) {
      return Array.from({ length: to - from + 1 }, (_, k) => (from + k) * step || 0);
    }
  }
  return [min, max];
}

/**
 * Which axis labels fit: placed from the right (the latest point always
 * shows), skipping any that would come within `gap` px of the one after it.
 */
export function visibleLabels(
  labels: readonly string[],
  xOf: (i: number) => number,
  width: number,
  gap = 12,
): Set<number> {
  const shown = new Set<number>();
  let nextEdge = Infinity;
  for (let i = labels.length - 1; i >= 0; i -= 1) {
    const w = labels[i]!.length * LABEL_CHAR_PX;
    const right = Math.min(xOf(i) + w / 2, width - 2);
    if (right + gap <= nextEdge) {
      shown.add(i);
      nextEdge = right - w;
    }
  }
  return shown;
}

/** The label's centre, kept inside the chart. */
export function clampLabelX(x: number, label: string, width: number) {
  const half = (label.length * LABEL_CHAR_PX) / 2;
  return Math.max(half + 2, Math.min(x, width - half - 2));
}
