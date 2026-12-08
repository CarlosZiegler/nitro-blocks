import type { LayoutLength } from "nitro-ui-renderer";
import { definePrimitive } from "../../core";

export type SkeletonVariant = "row" | "card" | "text";
export type SkeletonSize = "content";
/** Opacity breath is the default. `shimmer` is the highlight sweep. */
export type SkeletonAnimation = "pulse" | "shimmer";

export type SkeletonState = {
  readonly loading: boolean;
  readonly animated: boolean;
  readonly reducedMotion: boolean;
  readonly animation: SkeletonAnimation;
};

export interface SkeletonActions {
  getState(): SkeletonState;
}

export const skeletonPrimitive = definePrimitive<SkeletonState, SkeletonActions>()({
  parts: ["root", "shape", "line", "circle", "rect"],
});

/** A grouped placeholder does not announce itself or run a second shimmer. */
export function skeletonOwnsPresentation(grouped: boolean): boolean {
  return !grouped;
}

/**
 * A nested group copies the enclosing presentation. It does not keep its own loading flag,
 * motion, or busy region.
 */
export function resolveGroupedSkeleton(
  parent: SkeletonState | undefined,
  ownLoading: boolean,
  themeReducedMotion: boolean,
  animation: SkeletonAnimation = "pulse",
): { state: SkeletonState; ownsPresentation: boolean } {
  if (parent) return { state: parent, ownsPresentation: false };
  return {
    state: {
      loading: ownLoading,
      reducedMotion: themeReducedMotion,
      animated: shouldAnimateSkeleton(themeReducedMotion, ownLoading),
      animation,
    },
    ownsPresentation: true,
  };
}

/** Busy semantics and the shimmer follow loading. The group frame itself always stays mounted. */
export function skeletonGroupChrome(
  ownsPresentation: boolean,
  loading: boolean,
): { busy: boolean; shimmer: boolean } {
  const active = ownsPresentation && loading;
  return { busy: active, shimmer: active };
}

export function shouldAnimateSkeleton(reducedMotion: boolean, loading = true): boolean {
  return loading && !reducedMotion;
}

export function shouldRenderSkeletonPlaceholder(loading: boolean): boolean {
  return loading;
}

/**
 * What AutoSkeleton tells its semantics layer and its host. Lets the tests pin accessibility
 * and reduced-motion behavior without rendering the component.
 */
export function resolveAutoSkeletonChrome(
  loading: boolean,
  themeReducedMotion: boolean,
  animation: SkeletonAnimation = "pulse",
  overrideReducedMotion?: boolean,
): {
  loading: boolean;
  animating: boolean;
  shimmer: boolean;
  role: "text" | undefined;
  busy: boolean | undefined;
  interactive: boolean;
} {
  const reducedMotion = themeReducedMotion || overrideReducedMotion === true;
  const animated = shouldAnimateSkeleton(reducedMotion, loading);
  return {
    loading,
    animating: animated,
    shimmer: animation === "shimmer",
    role: loading ? "text" : undefined,
    busy: loading ? true : undefined,
    interactive: !loading,
  };
}

export function skeletonLineWidths(count: number): readonly LayoutLength[] {
  const safeCount = Math.max(1, Math.floor(count));
  if (safeCount === 1) return ["72%"];
  const widths: LayoutLength[] = [];
  for (let index = 0; index < safeCount; index += 1) {
    if (index === safeCount - 1) {
      widths.push("68%");
    } else if (index % 2 === 1) {
      widths.push("92%");
    } else {
      widths.push("100%");
    }
  }
  return widths;
}
