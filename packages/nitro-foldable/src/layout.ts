import type {
  DisplayFeature,
  FoldOrientation,
  HingeStatus,
  LayoutDirection,
  LayoutRect,
  NativeWindowState,
  OcclusionType,
  VerticalBarEdge,
} from "./WindowLayout.nitro";

/** Width classes with the Android breakpoints, which iPhone Duo matches: outer 466 pt compact, inner 669 pt medium. */
export type WidthSizeClass = "compact" | "medium" | "expanded" | "large" | "extraLarge";
export type HeightSizeClass = "compact" | "medium" | "expanded";
export type WindowOrientation = "portrait" | "landscape";
/**
 * - `flat`: open flat, or a device without a hinge.
 * - `book`: half open with a vertical fold; two panes side by side.
 * - `tabletop`: half open with a horizontal fold; content above, controls below.
 * - `closed`: folded shut, the app runs on the outer (cover) display.
 * - `unknown`: a hinge exists but its state is not known, e.g. a window that does not span the fold.
 */
export type FoldPosture = "flat" | "book" | "tabletop" | "closed" | "unknown";

export interface WindowSize {
  width: number;
  height: number;
}

export interface WindowLayout {
  windowSize: WindowSize;
  scale: number;
  orientation: WindowOrientation;
  widthSizeClass: WidthSizeClass;
  heightSizeClass: HeightSizeClass;
  posture: FoldPosture;
  hingeStatus: HingeStatus;
  /** The device can fold. */
  isFoldable: boolean;
  /** A fold or hinge crosses the window. */
  isSpanning: boolean;
  /** Content should stay off `hinge`: half open, or a physical hinge between two panels. */
  isSeparating: boolean;
  /** The fold or hinge that crosses the window, in window coordinates. */
  hinge: LayoutRect | undefined;
  foldOrientation: FoldOrientation | undefined;
  occlusionType: OcclusionType | undefined;
  verticalBarEdge: VerticalBarEdge;
  layoutDirection: LayoutDirection;
  displayFeatures: readonly DisplayFeature[];
  occlusions: readonly LayoutRect[];
  /**
   * The window split by a separating fold: two rects (left then right, or top then bottom),
   * otherwise one rect for the whole window. Each excludes the fold and its margins.
   */
  panes: readonly LayoutRect[];
}

export const widthBreakpoints = { medium: 600, expanded: 840, large: 1200, extraLarge: 1600 } as const;
export const heightBreakpoints = { medium: 480, expanded: 900 } as const;

export function widthSizeClassFor(width: number): WidthSizeClass {
  if (width >= widthBreakpoints.extraLarge) return "extraLarge";
  if (width >= widthBreakpoints.large) return "large";
  if (width >= widthBreakpoints.expanded) return "expanded";
  if (width >= widthBreakpoints.medium) return "medium";
  return "compact";
}

export function heightSizeClassFor(height: number): HeightSizeClass {
  if (height >= heightBreakpoints.expanded) return "expanded";
  if (height >= heightBreakpoints.medium) return "medium";
  return "compact";
}

function intersects(a: LayoutRect, width: number, height: number) {
  // A seamless fold can be a zero-width line, so touching counts as crossing.
  return a.x <= width && a.x + a.width >= 0 && a.y <= height && a.y + a.height >= 0;
}

function crossesWindow(feature: DisplayFeature, width: number, height: number) {
  const { bounds } = feature;
  if (!intersects(bounds, width, height)) return false;
  // A fold along the window's edge does not split it.
  return feature.orientation === "vertical"
    ? bounds.x > 0 && bounds.x + bounds.width < width
    : bounds.y > 0 && bounds.y + bounds.height < height;
}

/** The fold that matters for layout: the first separating one, else the first that crosses the window. */
export function primaryFeature(state: Pick<NativeWindowState, "displayFeatures" | "width" | "height">) {
  const crossing = state.displayFeatures.filter((feature) => crossesWindow(feature, state.width, state.height));
  return crossing.find((feature) => feature.isSeparating) ?? crossing[0];
}

export function postureFor(state: NativeWindowState, feature = primaryFeature(state)): FoldPosture {
  if (state.hingeStatus === "closed") return "closed";
  if (feature?.isSeparating && feature.state === "halfOpened") {
    return feature.orientation === "horizontal" ? "tabletop" : "book";
  }
  if (feature) return "flat";
  if (!state.hasHinge) return "flat";
  return state.hingeStatus === "unknown" ? "unknown" : "flat";
}

/** The window split around a separating fold, each pane clear of the fold and its margins. */
export function panesFor(width: number, height: number, feature: DisplayFeature | undefined): LayoutRect[] {
  const whole = { x: 0, y: 0, width, height };
  if (!feature?.isSeparating) return [whole];
  const { bounds, margins } = feature;
  if (feature.orientation === "vertical") {
    const end = Math.max(0, bounds.x - margins.left);
    const start = Math.min(width, bounds.x + bounds.width + margins.right);
    return [
      { x: 0, y: 0, width: end, height },
      { x: start, y: 0, width: Math.max(0, width - start), height },
    ];
  }
  const end = Math.max(0, bounds.y - margins.top);
  const start = Math.min(height, bounds.y + bounds.height + margins.bottom);
  return [
    { x: 0, y: 0, width, height: end },
    { x: 0, y: start, width, height: Math.max(0, height - start) },
  ];
}

export function deriveWindowLayout(state: NativeWindowState): WindowLayout {
  const { width, height } = state;
  const feature = primaryFeature(state);
  const isSeparating = feature?.isSeparating ?? false;
  const widthClass = state.systemWidthClass === "compact" ? "compact" : widthSizeClassFor(width);
  return {
    windowSize: { width, height },
    scale: state.scale,
    orientation: width > height ? "landscape" : "portrait",
    widthSizeClass: widthClass,
    heightSizeClass: heightSizeClassFor(height),
    posture: postureFor(state, feature),
    hingeStatus: state.hingeStatus,
    isFoldable: state.hasHinge || state.displayFeatures.length > 0,
    isSpanning: feature !== undefined,
    isSeparating,
    hinge: feature?.bounds,
    foldOrientation: feature?.orientation,
    occlusionType: feature?.occlusionType,
    verticalBarEdge: state.verticalBarEdge,
    layoutDirection: state.layoutDirection ?? "ltr",
    displayFeatures: state.displayFeatures,
    occlusions: state.occlusions,
    panes: panesFor(width, height, feature),
  };
}

/** A window without a hinge, used before the native module answers and on platforms without one. */
export const flatWindowState: NativeWindowState = {
  width: 0,
  height: 0,
  scale: 1,
  hingeStatus: "unknown",
  hasHinge: false,
  systemWidthClass: "unspecified",
  verticalBarEdge: "unspecified",
  displayFeatures: [],
  occlusions: [],
};

function sameRect(a: LayoutRect | undefined, b: LayoutRect | undefined) {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function sameFeature(a: DisplayFeature, b: DisplayFeature) {
  return (
    a.kind === b.kind &&
    a.orientation === b.orientation &&
    a.state === b.state &&
    a.occlusionType === b.occlusionType &&
    a.isSeparating === b.isSeparating &&
    sameRect(a.bounds, b.bounds) &&
    a.margins.top === b.margins.top &&
    a.margins.left === b.margins.left &&
    a.margins.bottom === b.margins.bottom &&
    a.margins.right === b.margins.right
  );
}

/** Native states that describe the same window. Listeners skip these, so React renders once per real change. */
export function sameWindowState(a: NativeWindowState, b: NativeWindowState) {
  return (
    a.width === b.width &&
    a.height === b.height &&
    a.scale === b.scale &&
    a.hingeStatus === b.hingeStatus &&
    a.hasHinge === b.hasHinge &&
    a.systemWidthClass === b.systemWidthClass &&
    a.verticalBarEdge === b.verticalBarEdge &&
    (a.layoutDirection ?? "ltr") === (b.layoutDirection ?? "ltr") &&
    a.displayFeatures.length === b.displayFeatures.length &&
    a.displayFeatures.every((feature, index) => sameFeature(feature, b.displayFeatures[index])) &&
    a.occlusions.length === b.occlusions.length &&
    a.occlusions.every((rect, index) => sameRect(rect, b.occlusions[index]))
  );
}
