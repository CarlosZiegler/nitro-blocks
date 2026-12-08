/**
 * A bounded buffer for streaming values and the scale that keeps a live line calm. The newest value
 * sits at the right edge; when the buffer is full each new value drops the oldest one, and the
 * host slides the line left by one slot instead of redrawing it in place.
 */
import { tickStep, type Domain } from "./scale";

export type LiveBuffer = {
  readonly values: readonly number[];
  readonly capacity: number;
  /** Values pushed over the buffer's life, including dropped ones. Keys points across shifts. */
  readonly total: number;
};

/** The largest window a live buffer keeps. */
export const MAX_LIVE_CAPACITY = 10_000;
/** The window used when a capacity is not a finite number. */
export const DEFAULT_LIVE_CAPACITY = 60;

/** A finite whole capacity between 2 and `MAX_LIVE_CAPACITY`. */
export function liveCapacity(capacity: number): number {
  if (!Number.isFinite(capacity)) return DEFAULT_LIVE_CAPACITY;
  return Math.min(MAX_LIVE_CAPACITY, Math.max(2, Math.floor(capacity)));
}

export function createLiveBuffer(capacity: number, initial: readonly number[] = []): LiveBuffer {
  const size = liveCapacity(capacity);
  const finite = initial.filter(Number.isFinite);
  return { values: finite.slice(-size), capacity: size, total: finite.length };
}

/**
 * Append values. `shift` is how many slots the existing line moved left, which is the number of
 * values appended while the buffer was already full; the host animates that slide.
 */
export function pushLive(buffer: LiveBuffer, ...incoming: number[]): { buffer: LiveBuffer; shift: number } {
  const finite = incoming.filter(Number.isFinite);
  if (!finite.length) return { buffer, shift: 0 };
  const combined = [...buffer.values, ...finite];
  const overflow = Math.max(0, combined.length - buffer.capacity);
  // Before the buffer fills, points are laid out from the right edge too, so every append shifts.
  return {
    buffer: { values: combined.slice(overflow), capacity: buffer.capacity, total: buffer.total + finite.length },
    shift: finite.length,
  };
}

/**
 * Slot positions for a live buffer: slot `capacity - 1` is the right edge and one slot is
 * `1 / (capacity - 1)` wide. A partly filled buffer starts in from the left.
 */
export function livePositions(length: number, capacity: number): number[] {
  const slots = Math.max(capacity - 1, 1);
  const offset = capacity - length;
  return Array.from({ length }, (_, index) => (index + offset) / slots);
}

/** The width of one slot in the unit square. */
export function liveSlot(capacity: number): number {
  return 1 / Math.max(capacity - 1, 1);
}

/**
 * The live value domain. It grows at once to fit a new extreme, with `headroom` of the span added
 * above and below, but shrinks only when the data uses less than `shrinkBelow` of it, so the line
 * does not breathe with every tick.
 */
export function liveDomain(
  previous: Domain | undefined,
  values: readonly number[],
  { headroom = 0.1, shrinkBelow = 0.5, tickCount = 4 }: { headroom?: number; shrinkBelow?: number; tickCount?: number } = {},
): Domain {
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  if (low > high) return previous ?? { min: 0, max: 1 };
  const target = paddedDomain(low, high, headroom, tickCount);
  if (!previous) return target;
  const fits = low >= previous.min && high <= previous.max;
  // Halves keep the width finite for data near the limits of a double.
  const used = (high / 2 - low / 2) / (previous.max / 2 - previous.min / 2 || 1);
  if (fits && used >= shrinkBelow) return previous;
  return target;
}

/**
 * `low`…`high` with `headroom` of the span on both sides, rounded out to a tick step. Finite and
 * increasing for any finite input: where padding or rounding would overflow a double, it keeps the
 * data's own bounds instead.
 */
function paddedDomain(low: number, high: number, headroom: number, tickCount: number): Domain {
  const width = high - low;
  // Work with half the span when the full one overflows (as for -1e308…1e308).
  const pad = Number.isFinite(width)
    ? (width || Math.abs(high) * 0.1 || 1) * headroom
    : (high / 2 - low / 2) * 2 * headroom;
  const padded = { min: low - pad, max: high + pad };
  // One rounding pass to a tick step: repeated passes would keep widening a live range.
  const step = tickStep(padded.min, padded.max, tickCount) || 1;
  const min = Number((Math.floor(padded.min / step) * step).toPrecision(12));
  const max = Number((Math.ceil(padded.max / step) * step).toPrecision(12));
  if (Number.isFinite(min) && Number.isFinite(max) && max > min) return { min, max };
  if (low < high) return { min: low, max: high };
  const room = Math.abs(low) * 0.1 || 1;
  return Number.isFinite(high + room) ? { min: low, max: high + room } : { min: low - room, max: high };
}

/** -1, 0 or 1: the direction of the last change, for momentum colors. */
export function liveMomentum(values: readonly number[]): -1 | 0 | 1 {
  const last = values.at(-1);
  const before = values.at(-2);
  if (last === undefined || before === undefined || last === before) return 0;
  return last > before ? 1 : -1;
}

/**
 * The direction a live series is moving, as the native live line detects it: over the newest 20
 * finite values, the change across the last 5 against the range of the 20. -1 falling, 1 rising,
 * 0 within 12 % of the range or with fewer than 5 values.
 */
export function liveTrend(values: ArrayLike<number>): -1 | 0 | 1 {
  const window: number[] = [];
  for (let index = values.length - 1; index >= 0 && window.length < 20; index--) {
    const value = values[index]!;
    if (Number.isFinite(value)) window.push(value);
  }
  if (window.length < 5) return 0;
  let low = window[0]!;
  let high = window[0]!;
  for (const value of window) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  // Halves keep the range finite near the limits of a double.
  const range = high / 2 - low / 2;
  if (!(range > 0)) return 0;
  const delta = window[0]! / 2 - window[4]! / 2;
  if (delta > 0.12 * range) return 1;
  if (delta < -0.12 * range) return -1;
  return 0;
}

/** Pulse ring progress at `time` seconds: every 1.5 s it grows for 0.9 s (0…1), then -1 (none). */
export function livePulse(time: number): number {
  if (!Number.isFinite(time)) return -1;
  const phase = ((time % 1.5) + 1.5) % 1.5;
  const progress = phase / 0.9;
  return progress <= 1 ? progress : -1;
}

/**
 * How far an exponential approach that covers `rate` of the gap per 60 Hz frame moves in `dt`
 * seconds, so the motion is the same at 60 and 120 Hz. `dt` is capped at 50 ms.
 */
export function liveFrameFactor(rate: number, dt: number): number {
  if (!(rate > 0)) return 0;
  if (rate >= 1) return 1;
  return 1 - (1 - rate) ** (Math.min(Math.max(dt, 0), 0.05) * 60);
}
