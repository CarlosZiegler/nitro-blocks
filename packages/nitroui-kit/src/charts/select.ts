/**
 * Selection math: which point a finger at `x` snaps to, and how a selection steps. The native hosts
 * run the same rule on the UI thread while scrubbing; these functions are its reference and serve
 * the controller, the agent actions and the tests.
 */

/** Index of the position nearest to `x` in ascending `positions`, or -1 when there are none. Ties go left. */
export function nearestIndex(positions: readonly number[], x: number): number {
  const count = positions.length;
  if (count === 0 || !Number.isFinite(x)) return -1;
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (positions[middle]! < x) low = middle + 1;
    else high = middle;
  }
  if (low > 0 && x - positions[low - 1]! <= positions[low]! - x) return low - 1;
  return low;
}

/** A valid selected index, or -1 for none. */
export function clampSelection(index: number | null | undefined, count: number): number {
  if (index === null || index === undefined || !Number.isInteger(index)) return -1;
  return index >= 0 && index < count ? index : -1;
}

/**
 * The next index when stepping by `delta` (VoiceOver swipes, an agent's `next`). With nothing
 * selected, a forward step starts at the first point and a backward step at the last.
 */
export function stepSelection(current: number, delta: number, count: number): number {
  if (count <= 0) return -1;
  if (current < 0 || current >= count) return delta >= 0 ? 0 : count - 1;
  return Math.min(count - 1, Math.max(0, current + delta));
}

/**
 * The ring segment under an angle given as a fraction of the sweep (0 at the start, 1 at the end),
 * or -1 in a gap. `segments` is `[start, end, start, end, …]` in the same fractions.
 */
export function segmentAt(segments: readonly number[], fraction: number): number {
  for (let index = 0; index * 2 + 1 < segments.length; index++) {
    if (fraction >= segments[index * 2]! && fraction <= segments[index * 2 + 1]!) return index;
  }
  return -1;
}
