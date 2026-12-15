import { expect, test } from "bun:test";
import {
  resolveAutoSkeletonChrome,
  resolveGroupedSkeleton,
  shouldAnimateSkeleton,
  shouldRenderSkeletonPlaceholder,
  skeletonGroupChrome,
  skeletonLineWidths,
  skeletonOwnsPresentation,
} from "../src/components/skeleton/primitive";

test("skeleton stays static under reduced motion or when finished loading", () => {
  expect(shouldAnimateSkeleton(false, true)).toBe(true);
  expect(shouldAnimateSkeleton(true, true)).toBe(false);
  expect(shouldAnimateSkeleton(false, false)).toBe(false);
  expect(shouldAnimateSkeleton(true, false)).toBe(false);
  expect(shouldRenderSkeletonPlaceholder(true)).toBe(true);
  expect(shouldRenderSkeletonPlaceholder(false)).toBe(false);
});

test("a skeleton group owns the single busy region and shimmer", () => {
  expect(skeletonOwnsPresentation(false)).toBe(true);
  expect(skeletonOwnsPresentation(true)).toBe(false);
});

test("a nested skeleton group inherits the enclosing presentation", () => {
  const parent = { loading: false, animated: false, reducedMotion: true, animation: "pulse" as const };
  expect(resolveGroupedSkeleton(parent, true, false)).toEqual({
    state: parent,
    ownsPresentation: false,
  });
  expect(skeletonGroupChrome(false, true)).toEqual({ busy: false, shimmer: false });
  expect(resolveGroupedSkeleton(undefined, true, false)).toEqual({
    state: { loading: true, animated: true, reducedMotion: false, animation: "pulse" },
    ownsPresentation: true,
  });
  expect(skeletonGroupChrome(true, true)).toEqual({ busy: true, shimmer: true });
  expect(skeletonGroupChrome(true, false)).toEqual({ busy: false, shimmer: false });
});

test("a group can ask for the shimmer sweep, and a nested group keeps that choice", () => {
  const parent = resolveGroupedSkeleton(undefined, true, false, "shimmer");
  expect(parent.state.animation).toBe("shimmer");
  expect(resolveGroupedSkeleton(parent.state, false, true, "pulse")).toEqual({
    state: parent.state,
    ownsPresentation: false,
  });
});

test("AutoSkeleton announces itself as busy while loading and recovers interaction after", () => {
  const loading = resolveAutoSkeletonChrome(true, false);
  expect(loading.loading).toBe(true);
  expect(loading.busy).toBe(true);
  expect(loading.role).toBe("text");
  expect(loading.interactive).toBe(false);
  expect(loading.animating).toBe(true);

  const done = resolveAutoSkeletonChrome(false, false);
  expect(done.loading).toBe(false);
  expect(done.busy).toBeUndefined();
  expect(done.role).toBeUndefined();
  expect(done.interactive).toBe(true);
  expect(done.animating).toBe(false);
});

test("AutoSkeleton stays still under Reduce Motion from the theme or an override", () => {
  const themed = resolveAutoSkeletonChrome(true, true);
  expect(themed.loading).toBe(true);
  expect(themed.busy).toBe(true);
  expect(themed.animating).toBe(false);

  const overridden = resolveAutoSkeletonChrome(true, false, "pulse", true);
  expect(overridden.animating).toBe(false);

  // The prop cannot restart motion the theme has reduced.
  const cantRestart = resolveAutoSkeletonChrome(true, true, "pulse", false);
  expect(cantRestart.animating).toBe(false);
});

test("AutoSkeleton flips to shimmer and keeps busy semantics", () => {
  const sweep = resolveAutoSkeletonChrome(true, false, "shimmer");
  expect(sweep.shimmer).toBe(true);
  expect(sweep.animating).toBe(true);
  expect(sweep.busy).toBe(true);
  const stillSweep = resolveAutoSkeletonChrome(true, true, "shimmer");
  expect(stillSweep.shimmer).toBe(true);
  expect(stillSweep.animating).toBe(false);
});

test("skeleton computes realistic content-matched line widths", () => {
  expect(skeletonLineWidths(1)).toEqual(["72%"]);
  expect(skeletonLineWidths(2)).toEqual(["100%", "68%"]);
  expect(skeletonLineWidths(3)).toEqual(["100%", "92%", "68%"]);
  expect(skeletonLineWidths(4)).toEqual(["100%", "92%", "100%", "68%"]);
});
