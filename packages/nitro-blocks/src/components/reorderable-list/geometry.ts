import type { ReorderTarget } from "./primitive";

export type Frame = { x: number; y: number; width: number; height: number };
export type Point = { x: number; y: number };

/**
 * The drop target in a vertical list for a finger at `y`: before the first other item whose middle
 * lies below the finger, or after the last one. Only mounted items have frames, which is enough:
 * the finger is always over the visible part of the list.
 */
export function listDropTarget(
  order: readonly string[],
  dragged: string,
  y: number,
  frames: ReadonlyMap<string, Frame>,
): ReorderTarget | undefined {
  let last: string | undefined;
  for (const key of order) {
    if (key === dragged) continue;
    const frame = frames.get(key);
    if (!frame) continue;
    if (y < frame.y + frame.height / 2) return { before: key };
    last = key;
  }
  return last === undefined ? undefined : { after: last };
}

/**
 * The drop target in a grid for a finger at `point`: the tile under the finger, or the nearest
 * one, and the side of it the finger is on. The leading side means "before" in reading order, so
 * right-to-left layouts flip it.
 */
export function gridDropTarget(
  dragged: string,
  point: Point,
  frames: ReadonlyMap<string, Frame>,
  rightToLeft: boolean,
): ReorderTarget | undefined {
  let best: { key: string; frame: Frame; distance: number } | undefined;
  for (const [key, frame] of frames) {
    if (key === dragged) continue;
    const dx = Math.max(frame.x - point.x, 0, point.x - (frame.x + frame.width));
    const dy = Math.max(frame.y - point.y, 0, point.y - (frame.y + frame.height));
    const distance = dx * dx + dy * dy;
    if (!best || distance < best.distance) best = { key, frame, distance };
  }
  if (!best) return undefined;
  const leading = point.x < best.frame.x + best.frame.width / 2;
  return leading !== rightToLeft ? { before: best.key } : { after: best.key };
}

/** A grid reads right to left when a later tile of the same row sits to the left of an earlier one. */
export function isRightToLeft(order: readonly string[], frames: ReadonlyMap<string, Frame>): boolean {
  let previous: Frame | undefined;
  for (const key of order) {
    const frame = frames.get(key);
    if (!frame) continue;
    if (previous && Math.abs(previous.y - frame.y) < 1) return frame.x < previous.x;
    previous = frame;
  }
  return false;
}

/**
 * Where the drop indicator goes for a target: a line across the gap of a list, a bar beside the
 * tile of a grid. Coordinates are in the same space as the frames.
 */
export function dropIndicatorFrame(
  target: ReorderTarget,
  frames: ReadonlyMap<string, Frame>,
  axis: "vertical" | "grid",
  thickness: number,
  rightToLeft = false,
): Frame | undefined {
  if (typeof target !== "object") return undefined;
  const before = "before" in target;
  const frame = frames.get(before ? target.before : target.after);
  if (!frame) return undefined;
  if (axis === "vertical") {
    const y = before ? frame.y : frame.y + frame.height;
    return { x: frame.x, y: y - thickness / 2, width: frame.width, height: thickness };
  }
  const leadingEdge = rightToLeft ? frame.x + frame.width : frame.x;
  const trailingEdge = rightToLeft ? frame.x : frame.x + frame.width;
  const x = before ? leadingEdge : trailingEdge;
  return { x: x - thickness / 2, y: frame.y, width: thickness, height: frame.height };
}

/**
 * Auto-scroll speed in points per second for a finger at `y` in a viewport: zero in the middle,
 * rising linearly to `maximum` across an edge zone, negative toward the top.
 */
export function edgeVelocity(y: number, viewport: Frame, zone: number, maximum: number): number {
  if (viewport.height <= zone * 2 || zone <= 0) return 0;
  const top = y - viewport.y;
  const bottom = viewport.y + viewport.height - y;
  if (top < zone) return -maximum * Math.min(1, (zone - top) / zone);
  if (bottom < zone) return maximum * Math.min(1, (zone - bottom) / zone);
  return 0;
}
