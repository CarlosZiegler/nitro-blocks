import {
  actionDetails,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
} from "../../core";

/** What moved the carousel. `source` says who asked; `reason` says how. */
export type CarouselChangeReason =
  /** A drag or a fling settled on another item. */
  | "swipe"
  /** The autoplay timer advanced. */
  | "autoplay"
  /** A dot of the page indicator was tapped or adjusted. */
  | "indicator"
  /** VoiceOver or TalkBack stepped through the items (adjust or scroll gesture). */
  | "accessibility"
  /** The controller or the agent called `select`, `next` or `previous`. */
  | "command";

export type CarouselChangeDetails = ActionDetails & { readonly reason: CarouselChangeReason };

/** Where a resting item sits in the viewport. `center` shows a peek of both neighbours. */
export type CarouselAlign = "start" | "center";
/** A native effect applied to items as they move, driven by the scroll position on the UI thread. */
export type CarouselEffect = "none" | "scale" | "parallax";
/** `page`: one item per swipe. `free`: a fling may travel several items, then snaps. */
export type CarouselSnap = "page" | "free";
/** Points, or a share of the viewport width such as `"80%"`. */
export type CarouselItemWidth = number | `${number}%`;
/**
 * `adjustable`: the carousel is one VoiceOver/TalkBack element; swipe up/down (or the adjust
 * actions) moves between items and double tap activates the current one. `items`: every item's
 * content stays reachable and the scroll gestures page.
 */
export type CarouselAccessibilityMode = "adjustable" | "items";
export type CarouselDirection = "auto" | "ltr" | "rtl";
export type CarouselSize = "md";
export type CarouselVariant = "default";

export type CarouselState = {
  /** The selected item. */
  index: number;
  count: number;
  disabled: boolean;
  /** Autoplay is on and not paused by the app. */
  playing: boolean;
  /** This item is the selected one (`item` part only). */
  selected: boolean;
};

export type CarouselActions = {
  select(index: number, source?: ActionSource): ChangeStatus;
  next(source?: ActionSource): ChangeStatus;
  previous(source?: ActionSource): ChangeStatus;
  /** Resume autoplay. `unavailable` without an autoplay interval. */
  play(source?: ActionSource): ActionStatus;
  pause(source?: ActionSource): ActionStatus;
};

export const carouselPrimitive = definePrimitive<CarouselState, CarouselActions>()({
  parts: ["root", "viewport", "item", "indicator"],
});

export function carouselDetails(source: ActionSource, reason: CarouselChangeReason): CarouselChangeDetails {
  const details = actionDetails(source);
  return {
    reason,
    get source() {
      return details.source;
    },
    get defaultPrevented() {
      return details.defaultPrevented;
    },
    preventDefault() {
      details.preventDefault();
    },
  };
}

export function isCarouselIndex(input: unknown): input is number {
  return typeof input === "number" && Number.isInteger(input) && input >= 0;
}

/** A width in points for an item, given the viewport width. Never wider than the viewport. */
export function resolveItemWidth(width: CarouselItemWidth, viewport: number): number {
  const points = typeof width === "number" ? width : (Number.parseFloat(width) / 100) * viewport;
  if (!Number.isFinite(points) || points <= 0) return Math.max(viewport, 1);
  return Math.min(points, Math.max(viewport, 1));
}

export type CarouselGeometryInput = {
  widths: readonly number[];
  gap: number;
  viewport: number;
  align: CarouselAlign;
  /** Leading and trailing space for `align: "start"`. */
  inset: number;
  loop: boolean;
};

export type CarouselGeometry = {
  count: number;
  /** Item start positions inside one cycle, from 0. */
  starts: number[];
  widths: number[];
  /** Resting scroll offsets of the first cycle's items, in item order. */
  snapOffsets: number[];
  /** One cycle's width including the gap that joins it to the next; zero without a loop. */
  cycleLength: number;
  /** Repetitions of the items; 1 without a loop. */
  cycles: number;
  virtualCount: number;
  /** Where the first cycle starts in the scroll content. */
  base: number;
  contentLength: number;
  viewport: number;
};

const emptyGeometry = (viewport: number): CarouselGeometry => ({
  count: 0,
  starts: [],
  widths: [],
  snapOffsets: [],
  cycleLength: 0,
  cycles: 1,
  virtualCount: 0,
  base: 0,
  contentLength: viewport,
  viewport,
});

/** The most content a looping strip lays out, in points, before it stops adding cycles. */
export const MAX_LOOP_LENGTH = 20_000_000;

/**
 * Where every item sits and where the strip rests for each item. A loop repeats the items in
 * cycles (an odd number, at least three) and starts in the middle one, so a person can swipe
 * either way for a long time; only the items near the viewport are ever mounted.
 */
export function carouselGeometry({ widths, gap, viewport, align, inset, loop }: CarouselGeometryInput): CarouselGeometry {
  const count = widths.length;
  if (count === 0 || viewport <= 0) return emptyGeometry(Math.max(viewport, 0));
  const starts: number[] = [];
  let cursor = 0;
  for (const width of widths) {
    starts.push(cursor);
    cursor += width + gap;
  }
  const last = count - 1;
  const span = starts[last]! + widths[last]!;
  const looping = loop && count > 1;
  const cycleLength = looping ? span + gap : 0;
  const cycles = looping ? oddCycles(cycleLength) : 1;
  const lead = looping ? viewport : align === "center" ? Math.max(0, (viewport - widths[0]!) / 2) : inset;
  const trail = looping ? viewport : align === "center" ? Math.max(0, (viewport - widths[last]!) / 2) : inset;
  const contentLength = looping ? lead + cycles * cycleLength + trail : Math.max(lead + span + trail, viewport);
  const maxOffset = Math.max(0, contentLength - viewport);
  const snapOffsets = widths.map((width, index) => {
    const start = lead + starts[index]!;
    const resting = align === "center" ? start + width / 2 - viewport / 2 : start - inset;
    return looping ? resting : Math.min(Math.max(resting, 0), maxOffset);
  });
  return {
    count,
    starts,
    widths: [...widths],
    snapOffsets,
    cycleLength,
    cycles,
    virtualCount: count * cycles,
    base: lead,
    contentLength,
    viewport,
  };
}

function oddCycles(cycleLength: number) {
  const fit = Math.floor(MAX_LOOP_LENGTH / Math.max(cycleLength, 1));
  const bounded = Math.min(Math.max(fit, 3), 2001);
  return bounded % 2 === 0 ? bounded - 1 : bounded;
}

/** The item an index into the repeated strip shows. */
export function realIndex(virtual: number, count: number): number {
  if (count <= 0) return 0;
  return ((virtual % count) + count) % count;
}

/** The repeated-strip index a carousel shows first for `index`: its copy in the middle cycle. */
export function initialVirtual(geometry: Pick<CarouselGeometry, "count" | "cycles">, index: number): number {
  if (geometry.count === 0) return 0;
  const clamped = Math.min(Math.max(index, 0), geometry.count - 1);
  return Math.floor(geometry.cycles / 2) * geometry.count + clamped;
}

/** Start of a repeated-strip item in scroll content points. */
export function itemStart(geometry: CarouselGeometry, virtual: number): number {
  const index = realIndex(virtual, geometry.count);
  const cycle = Math.floor(virtual / Math.max(geometry.count, 1));
  return geometry.base + cycle * geometry.cycleLength + (geometry.starts[index] ?? 0);
}

/** Resting scroll offset of a repeated-strip item. The native host uses the same formula. */
export function snapOffset(geometry: CarouselGeometry, virtual: number): number {
  const index = realIndex(virtual, geometry.count);
  const cycle = Math.floor(virtual / Math.max(geometry.count, 1));
  return cycle * geometry.cycleLength + (geometry.snapOffsets[index] ?? 0);
}

/**
 * The repeated-strip index to move to for `target`, starting from `current`. A loop takes the
 * shorter way round; `direction` forces it (1 forward, -1 back) for next/previous.
 */
export function nearestVirtual(
  geometry: Pick<CarouselGeometry, "count" | "virtualCount" | "cycles">,
  current: number,
  target: number,
  direction: 0 | 1 | -1 = 0,
): number {
  const { count } = geometry;
  if (count === 0) return 0;
  if (geometry.cycles === 1) return Math.min(Math.max(target, 0), count - 1);
  const from = realIndex(current, count);
  let delta = target - from;
  if (direction > 0 && delta <= 0) delta += count;
  else if (direction < 0 && delta >= 0) delta -= count;
  else if (direction === 0) {
    if (delta > count / 2) delta -= count;
    if (delta < -count / 2) delta += count;
  }
  return Math.min(Math.max(current + delta, 0), geometry.virtualCount - 1);
}

/** The neighbour of `index`, or undefined at an end of a strip that does not loop. */
export function stepIndex(index: number, delta: 1 | -1, count: number, loop: boolean): number | undefined {
  if (count === 0) return undefined;
  const next = index + delta;
  if (next >= 0 && next < count) return next;
  return loop && count > 1 ? realIndex(next, count) : undefined;
}

/**
 * The repeated-strip items to mount: the ones the native host reports near the viewport, plus
 * `windowSize` on each side. Everything else stays unmounted, so a long list costs a few views.
 */
export function mountedRange(
  visible: readonly [number, number],
  windowSize: number,
  virtualCount: number,
): [number, number] {
  if (virtualCount === 0) return [0, -1];
  const size = Math.max(0, Math.floor(windowSize));
  const first = Math.max(0, Math.min(visible[0], visible[1]) - size);
  const last = Math.min(virtualCount - 1, Math.max(visible[0], visible[1]) + size);
  return [first, last];
}

/** Items whose resting offset is within one viewport of `offset`: the ones that can be on screen. */
export function visibleRange(geometry: CarouselGeometry, offset: number): [number, number] {
  if (geometry.virtualCount === 0) return [0, -1];
  let first = -1;
  let last = -1;
  // Binary search the first item whose resting offset is past offset - viewport.
  let low = 0;
  let high = geometry.virtualCount - 1;
  const min = offset - geometry.viewport;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (snapOffset(geometry, middle) <= min) low = middle + 1;
    else high = middle;
  }
  first = low;
  last = first;
  const max = offset + geometry.viewport;
  while (last + 1 < geometry.virtualCount && snapOffset(geometry, last + 1) < max) last += 1;
  return [first, last];
}

/** The text VoiceOver and TalkBack speak as the value of an adjustable carousel. */
export function carouselValueText(itemLabel: string | undefined, position: string): string {
  return itemLabel ? `${itemLabel}, ${position}` : position;
}

/** The language-neutral position text used when the app gives no `positionLabel`. */
export function defaultPositionLabel(position: number, count: number): string {
  return `${position} / ${count}`;
}
