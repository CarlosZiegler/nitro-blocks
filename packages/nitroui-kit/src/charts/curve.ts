/**
 * Curves as compact path data. Every segment is a cubic Bézier, so a native host can morph one path
 * into another with the same number of points by moving control points, which is what Core
 * Animation does with `path` and what the Android host does with its float arrays.
 *
 * Encoding, all in the unit square:
 * - `PATH_MOVE x y` starts a run;
 * - `PATH_CUBIC c1x c1y c2x c2y x y` continues it.
 *
 * Interpolation is affine-invariant, so scaling the unit square to the view's bounds afterwards
 * gives the same curve as computing it in points.
 */

export const PATH_MOVE = 0;
export const PATH_CUBIC = 1;

export type Curve = "monotone" | "linear" | "step";
export type Point = { readonly x: number; readonly y: number };

function sign(value: number) {
  return value < 0 ? -1 : value > 0 ? 1 : 0;
}

/**
 * Tangents for monotone cubic interpolation (Steffen, 1990): a curve through the points that never
 * overshoots them, so a series that only rises draws a line that only rises. Interior tangents are
 * zero at local extrema and limited by both neighbouring secants elsewhere. The end tangents are
 * one-sided and clamped the same way.
 */
export function monotoneTangents(points: readonly Point[]): number[] {
  const n = points.length;
  if (n < 2) return n === 1 ? [0] : [];
  const secants: number[] = [];
  const widths: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const width = points[i + 1]!.x - points[i]!.x;
    widths.push(width);
    secants.push(width === 0 ? 0 : (points[i + 1]!.y - points[i]!.y) / width);
  }
  const tangents = Array.from({ length: n }, () => 0);
  for (let i = 1; i < n - 1; i++) {
    const before = secants[i - 1]!;
    const after = secants[i]!;
    const h0 = widths[i - 1]!;
    const h1 = widths[i]!;
    if (before * after <= 0 || h0 + h1 === 0) continue;
    const parabola = (before * h1 + after * h0) / (h0 + h1);
    tangents[i] = (sign(before) + sign(after)) * Math.min(Math.abs(before), Math.abs(after), 0.5 * Math.abs(parabola));
  }
  const end = (secant: number, neighbour: number) => {
    const one = (3 * secant - neighbour) / 2;
    if (sign(one) !== sign(secant)) return 0;
    return Math.abs(one) > 3 * Math.abs(secant) ? 3 * secant : one;
  };
  tangents[0] = n === 2 ? secants[0]! : end(secants[0]!, tangents[1]!);
  tangents[n - 1] = n === 2 ? secants[0]! : end(secants[n - 2]!, tangents[n - 2]!);
  return tangents;
}

function cubicLine(out: number[], from: Point, to: Point) {
  const dx = (to.x - from.x) / 3;
  const dy = (to.y - from.y) / 3;
  out.push(PATH_CUBIC, from.x + dx, from.y + dy, to.x - dx, to.y - dy, to.x, to.y);
}

function appendRun(out: number[], run: readonly Point[], curve: Curve) {
  const first = run[0];
  if (!first) return;
  out.push(PATH_MOVE, first.x, first.y);
  if (curve === "linear") {
    for (let i = 1; i < run.length; i++) cubicLine(out, run[i - 1]!, run[i]!);
    return;
  }
  if (curve === "step") {
    // Change value halfway between two points: across, up or down, across.
    for (let i = 1; i < run.length; i++) {
      const from = run[i - 1]!;
      const to = run[i]!;
      const middle = (from.x + to.x) / 2;
      cubicLine(out, from, { x: middle, y: from.y });
      cubicLine(out, { x: middle, y: from.y }, { x: middle, y: to.y });
      cubicLine(out, { x: middle, y: to.y }, to);
    }
    return;
  }
  const tangents = monotoneTangents(run);
  for (let i = 1; i < run.length; i++) {
    const from = run[i - 1]!;
    const to = run[i]!;
    const third = (to.x - from.x) / 3;
    out.push(
      PATH_CUBIC,
      from.x + third,
      from.y + tangents[i - 1]! * third,
      to.x - third,
      to.y - tangents[i]! * third,
      to.x,
      to.y,
    );
  }
}

/**
 * Path data through points in x order. A point with a non-finite `y` is a gap: the line stops and
 * starts a new run after it.
 */
export function curvePath(points: readonly Point[], curve: Curve = "monotone"): number[] {
  const out: number[] = [];
  let run: Point[] = [];
  for (const point of points) {
    if (Number.isFinite(point.y) && Number.isFinite(point.x)) {
      run.push(point);
      continue;
    }
    appendRun(out, run, curve);
    run = [];
  }
  appendRun(out, run, curve);
  return out;
}

/** The number of points (moves and segment ends) in encoded path data. */
export function pathPointCount(path: readonly number[]): number {
  let count = 0;
  for (let i = 0; i < path.length; ) {
    count++;
    i += path[i] === PATH_MOVE ? 3 : 7;
  }
  return count;
}

/** Two paths morph point by point when their commands line up. */
export function pathsAreCompatible(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; ) {
    if (a[i] !== b[i]) return false;
    i += a[i] === PATH_MOVE ? 3 : 7;
  }
  return true;
}

/** Evaluate a cubic segment at `t`, for tests and for placing labels on a curve. */
export function cubicAt(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}
