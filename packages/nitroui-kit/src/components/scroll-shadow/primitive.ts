import { definePrimitive } from "../../core";

export type ScrollShadowOrientation = "vertical" | "horizontal";
/** `auto` fades an edge only while content hides behind it; `always` and `never` fix both edges. */
export type ScrollShadowVisibility = "auto" | "always" | "never";
export type ScrollShadowState = { visibility: ScrollShadowVisibility; size: number };
export type ScrollShadowActions = Record<string, never>;

export const scrollShadowPrimitive = definePrimitive<ScrollShadowState, ScrollShadowActions>()({
  parts: ["root", "content"],
});

/** The scroll position along the fading axis, as UIKit reports it. */
export type ScrollMetrics = {
  offset: number;
  contentLength: number;
  viewportLength: number;
  insetStart?: number;
  insetEnd?: number;
};

/**
 * How strongly each edge fades, from 0 to 1. The native view computes the same values on every
 * scroll; this copy documents the rule and keeps it under test.
 */
export function scrollShadowEdges(
  visibility: ScrollShadowVisibility,
  size: number,
  { offset, contentLength, viewportLength, insetStart = 0, insetEnd = 0 }: ScrollMetrics,
) {
  if (visibility === "never" || !Number.isFinite(size) || size <= 0) return { start: 0, end: 0 };
  if (visibility === "always") return { start: 1, end: 1 };
  const scrolled = offset + insetStart;
  const overflow = contentLength + insetStart + insetEnd - viewportLength;
  if (overflow <= 0.5) return { start: 0, end: 0 };
  const ramp = (distance: number) => Math.min(Math.max(distance / size, 0), 1);
  return { start: ramp(scrolled), end: ramp(overflow - scrolled) };
}
