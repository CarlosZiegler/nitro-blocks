import type { LayoutRect, WidthSizeClass, WindowLayout } from "nitro-blocks-foldable";
import type { OverlayInsets, OverlayRegion } from "../native/presentation/overlay-region";

export type { LayoutRect } from "nitro-blocks-foldable";

const none: OverlayInsets = { top: 0, left: 0, bottom: 0, right: 0 };

/** A window rect in the coordinates of a container whose window frame is `frame`. */
export function toLocal(rect: LayoutRect, frame: LayoutRect): LayoutRect {
  return { x: rect.x - frame.x, y: rect.y - frame.y, width: rect.width, height: rect.height };
}

export type FoldSplitMode = "single" | "columns" | "rows";
/**
 * Why the split looks the way it does:
 * - `fold`: side by side, divided at a vertical fold (book, or open flat on a foldable).
 * - `tabletop`: stacked above and below a separating horizontal fold.
 * - `wide`: side by side by `ratio`, a wide window without a fold in the way.
 * - `compact`: one pane, or both stacked when `compactPane` is `stack`.
 */
export type FoldSplitReason = "fold" | "tabletop" | "wide" | "compact";
export type CompactPane = "primary" | "secondary" | "stack";

export interface FoldSplitOptions {
  /** Share of the width (or height, when stacked) for the primary pane without a fold. Defaults to 0.4. */
  ratio?: number;
  /** Narrowest pane that columns may produce. Defaults to 280. */
  minPaneWidth?: number;
  /** What a compact window shows. Defaults to `primary`; the app switches to `secondary` to show details. */
  compactPane?: CompactPane;
  /** Split above and below a separating horizontal fold. Defaults to true. */
  tabletop?: boolean;
  /** Space kept clear on each side of the fold, added to the system's own margins. Defaults to 0. */
  foldGutter?: number;
}

export interface FoldSplitLayout {
  mode: FoldSplitMode;
  reason: FoldSplitReason;
  /** Pane rects in the container's coordinates. A hidden pane has zero size. */
  primary: LayoutRect;
  secondary: LayoutRect;
  primaryHidden: boolean;
  secondaryHidden: boolean;
  /** The fold the split is aligned to, in the container's coordinates. */
  fold: LayoutRect | undefined;
}

const empty = (x = 0, y = 0): LayoutRect => ({ x, y, width: 0, height: 0 });

/** Whether a fold in local coordinates crosses the container on the axis it divides. */
function crossing(fold: LayoutRect, width: number, height: number, vertical: boolean) {
  return vertical
    ? fold.x > 0 && fold.x + fold.width < width && fold.y < height && fold.y + fold.height > 0
    : fold.y > 0 && fold.y + fold.height < height && fold.x < width && fold.x + fold.width > 0;
}

/**
 * Where the two panes of a `FoldAwareSplit` go, given the container's window frame and the window layout.
 *
 * 1. A separating horizontal fold (tabletop, Flex Mode) stacks the panes above and below it.
 * 2. A vertical fold that crosses the container divides it there, flat or half open, so the panes
 *    match the halves of the display. Half open always splits; flat splits when the window is wide.
 * 3. A wide window (at least 600 wide and 480 tall) puts the panes side by side by `ratio`.
 * 4. Otherwise one pane fills the container, or both stack with `compactPane: "stack"`.
 */
export function foldSplitLayout(
  frame: LayoutRect,
  layout: WindowLayout,
  options: FoldSplitOptions = {},
): FoldSplitLayout {
  const { width, height } = frame;
  const rtl = layout.layoutDirection === "rtl";
  const ratio = Math.min(0.8, Math.max(0.2, options.ratio ?? 0.4));
  const minPane = options.minPaneWidth ?? 280;
  const gutter = options.foldGutter ?? 0;
  const feature = layout.displayFeatures.find((candidate) => candidate.bounds === layout.hinge);
  const margins = feature?.margins ?? none;
  const fold = layout.hinge ? toLocal(layout.hinge, frame) : undefined;

  if (fold && layout.foldOrientation === "horizontal" && layout.isSeparating && options.tabletop !== false) {
    if (crossing(fold, width, height, false)) {
      const end = Math.max(0, fold.y - margins.top - gutter);
      const start = Math.min(height, fold.y + fold.height + margins.bottom + gutter);
      return {
        mode: "rows",
        reason: "tabletop",
        primary: { x: 0, y: 0, width, height: end },
        secondary: { x: 0, y: start, width, height: Math.max(0, height - start) },
        primaryHidden: false,
        secondaryHidden: false,
        fold,
      };
    }
  }

  if (fold && layout.foldOrientation === "vertical" && (layout.isSeparating || layout.widthSizeClass !== "compact")) {
    if (crossing(fold, width, height, true)) {
      const end = Math.max(0, fold.x - margins.left - gutter);
      const start = Math.min(width, fold.x + fold.width + margins.right + gutter);
      const left = { x: 0, y: 0, width: end, height };
      const right = { x: start, y: 0, width: Math.max(0, width - start), height };
      return {
        mode: "columns",
        reason: "fold",
        primary: rtl ? right : left,
        secondary: rtl ? left : right,
        primaryHidden: false,
        secondaryHidden: false,
        fold,
      };
    }
  }

  // Medium width with a compact height (a phone in landscape) is too short for two panes.
  if (width >= 600 && height >= 480 && width * ratio >= minPane && width * (1 - ratio) >= minPane) {
    const primaryWidth = Math.round(width * ratio);
    return {
      mode: "columns",
      reason: "wide",
      primary: { x: rtl ? width - primaryWidth : 0, y: 0, width: primaryWidth, height },
      secondary: { x: rtl ? 0 : primaryWidth, y: 0, width: width - primaryWidth, height },
      primaryHidden: false,
      secondaryHidden: false,
      fold: undefined,
    };
  }

  const compactPane = options.compactPane ?? "primary";
  if (compactPane === "stack") {
    const primaryHeight = Math.round(height * ratio);
    return {
      mode: "rows",
      reason: "compact",
      primary: { x: 0, y: 0, width, height: primaryHeight },
      secondary: { x: 0, y: primaryHeight, width, height: height - primaryHeight },
      primaryHidden: false,
      secondaryHidden: false,
      fold: undefined,
    };
  }
  const whole = { x: 0, y: 0, width, height };
  const showPrimary = compactPane === "primary";
  return {
    mode: "single",
    reason: "compact",
    primary: showPrimary ? whole : empty(),
    secondary: showPrimary ? empty() : whole,
    primaryHidden: !showPrimary,
    secondaryHidden: showPrimary,
    fold: undefined,
  };
}

/**
 * Which side of a separating fold an overlay uses. Leading and trailing follow the language
 * direction in book posture. Top and bottom follow the physical order, including in tabletop.
 * Auto picks the larger side in book posture (leading when equal) and the lower side in tabletop.
 */
export type OverlayPane = "auto" | "leading" | "trailing" | "top" | "bottom";

/** The pane an overlay should use, or undefined when nothing separates the window. */
export function overlayPane(layout: WindowLayout, pane: OverlayPane = "auto"): LayoutRect | undefined {
  if (!layout.isSeparating || layout.panes.length < 2) return undefined;
  const [first, second] = layout.panes as [LayoutRect, LayoutRect];
  if (pane === "top") return first;
  if (pane === "bottom") return second;
  if (layout.foldOrientation === "horizontal") return pane === "leading" ? first : second;
  const [leading, trailing] = layout.layoutDirection === "rtl" ? [second, first] : [first, second];
  if (pane === "leading") return leading;
  if (pane === "trailing") return trailing;
  return trailing.width > leading.width ? trailing : leading;
}

/** Space an overlay keeps clear from each window edge so it stays on one side of a separating fold. */
export function foldOverlayInsets(layout: WindowLayout, pane: OverlayPane = "auto"): OverlayInsets {
  const rect = overlayPane(layout, pane);
  if (!rect) return none;
  const { width, height } = layout.windowSize;
  return {
    top: rect.y,
    left: rect.x,
    bottom: Math.max(0, height - rect.y - rect.height),
    right: Math.max(0, width - rect.x - rect.width),
  };
}

/** The overlay region for a window layout: the chosen side of a separating fold, or the whole window. */
export function foldOverlayRegion(layout: WindowLayout, pane: OverlayPane = "auto"): OverlayRegion {
  const insets = foldOverlayInsets(layout, pane);
  return {
    insets,
    width: Math.max(0, layout.windowSize.width - insets.left - insets.right),
    height: Math.max(0, layout.windowSize.height - insets.top - insets.bottom),
  };
}

export interface FoldSafeOptions {
  /** Which side of a separating fold to keep. Defaults to `auto`; `none` ignores the fold. */
  pane?: OverlayPane | "none";
  /** Also clear cameras, the Dynamic Island and cutouts that reach into the container. Defaults to true. */
  occlusions?: boolean;
  /** Safe-area insets of the window, e.g. from `useSafeAreaInsets()`, which include the vertical bar. */
  safeArea?: OverlayInsets;
}

/**
 * Padding that keeps a container's content on one side of a separating fold, inside the safe area
 * and off occluded regions. `frame` is the container's window frame.
 */
export function foldSafePadding(frame: LayoutRect, layout: WindowLayout, options: FoldSafeOptions = {}): OverlayInsets {
  const { width: windowWidth, height: windowHeight } = layout.windowSize;
  const safe = options.safeArea ?? none;
  if (windowWidth <= 0 || windowHeight <= 0) {
    // Keep trailing insets until the window edges can be measured.
    return {
      top: Math.max(0, safe.top - frame.y),
      left: Math.max(0, safe.left - frame.x),
      bottom: safe.bottom,
      right: safe.right,
    };
  }
  let left = safe.left;
  let top = safe.top;
  let right = windowWidth - safe.right;
  let bottom = windowHeight - safe.bottom;
  const pane = options.pane === "none" ? undefined : overlayPane(layout, options.pane);
  if (pane) {
    left = Math.max(left, pane.x);
    top = Math.max(top, pane.y);
    right = Math.min(right, pane.x + pane.width);
    bottom = Math.min(bottom, pane.y + pane.height);
  }
  if (options.occlusions !== false) {
    for (const rect of layout.occlusions) {
      // Push the nearest edge of the region past an occlusion that reaches into it.
      if (rect.x >= right || rect.x + rect.width <= left || rect.y >= bottom || rect.y + rect.height <= top) continue;
      const distances = [
        { edge: "top", value: rect.y + rect.height - top },
        { edge: "bottom", value: bottom - rect.y },
        { edge: "left", value: rect.x + rect.width - left },
        { edge: "right", value: right - rect.x },
      ].sort((a, b) => a.value - b.value);
      switch (distances[0]?.edge) {
        case "top":
          top = rect.y + rect.height;
          break;
        case "bottom":
          bottom = rect.y;
          break;
        case "left":
          left = rect.x + rect.width;
          break;
        default:
          right = rect.x;
      }
    }
  }
  return {
    top: Math.max(0, top - frame.y),
    left: Math.max(0, left - frame.x),
    bottom: Math.max(0, frame.y + frame.height - bottom),
    right: Math.max(0, frame.x + frame.width - right),
  };
}

/** Columns per width class. */
export type AdaptiveColumns = Partial<Record<WidthSizeClass, number>>;

export const defaultAdaptiveColumns: Record<WidthSizeClass, number> = {
  compact: 2,
  medium: 4,
  expanded: 4,
  large: 6,
  extraLarge: 8,
};

/** Grid columns for an undivided window, by its width class. */
export function adaptiveColumns(layout: WindowLayout, columns: AdaptiveColumns = {}): number {
  return Math.max(1, Math.round(columns[layout.widthSizeClass] ?? defaultAdaptiveColumns[layout.widthSizeClass]));
}

export interface AdaptiveGridPane {
  /** The grid's frame in window coordinates. */
  frame: LayoutRect;
  columns: number;
}

function verticalPaneFrames(layout: WindowLayout): [LayoutRect, LayoutRect] | undefined {
  const hinge = layout.hinge;
  if (!hinge || layout.foldOrientation !== "vertical") return undefined;
  const { width, height } = layout.windowSize;
  const margins = layout.displayFeatures.find((feature) => feature.bounds === hinge)?.margins ?? none;
  const left = { x: 0, y: 0, width: Math.max(0, hinge.x - margins.left), height };
  const x = Math.min(width, hinge.x + hinge.width + margins.right);
  const right = { x, y: 0, width: width - x, height };
  return layout.layoutDirection === "rtl" ? [right, left] : [left, right];
}

/** One grid per side of a vertical fold. The column budget follows the usable pane widths. */
export function adaptiveGridPanes(layout: WindowLayout, columns: AdaptiveColumns = {}): AdaptiveGridPane[] {
  const { width, height } = layout.windowSize;
  const count = adaptiveColumns(layout, columns);
  const frames = verticalPaneFrames(layout);
  if (!frames) return [{ frame: { x: 0, y: 0, width, height }, columns: count }];

  const [leading, trailing] = frames;
  if (leading.width === 0) return [{ frame: trailing, columns: count }];
  if (trailing.width === 0) return [{ frame: leading, columns: count }];
  const budget = Math.max(2, count);
  const leadingCount = Math.min(budget - 1, Math.max(1, Math.round(budget * leading.width / (leading.width + trailing.width))));
  return [{ frame: leading, columns: leadingCount }, { frame: trailing, columns: budget - leadingCount }];
}

/**
 * Sheet detents that stay below a separating horizontal fold: in tabletop a sheet rises no higher
 * than the lower half. Fractions of the window height, increasing, at most one.
 */
export function foldSafeSheetDetents(layout: WindowLayout, detents: readonly number[]): number[] {
  if (!layout.isSeparating || layout.foldOrientation !== "horizontal" || layout.panes.length < 2) return [...detents];
  const lower = layout.panes[1] as LayoutRect;
  const limit = Math.floor((lower.height / layout.windowSize.height) * 100) / 100;
  if (!(limit > 0)) return [...detents];
  const clamped = detents.map((detent) => Math.min(detent, limit));
  return clamped.filter((detent, index) => index === 0 || detent > (clamped[index - 1] as number));
}

export type ToolbarDock = "bottom" | "left" | "right";

/**
 * Where a floating toolbar docks. On iPhone Duo the system puts its bars in a vertical bar on the
 * camera edge, which does not flip for right-to-left layouts; a floating toolbar docks beside it.
 * Elsewhere it stays at the bottom.
 */
export function toolbarDock(layout: Pick<WindowLayout, "verticalBarEdge">): ToolbarDock {
  if (layout.verticalBarEdge === "leading") return "left";
  if (layout.verticalBarEdge === "trailing") return "right";
  return "bottom";
}

/**
 * A sidebar width that puts a split navigator's column divider on a vertical fold, for
 * `Split.Navigator` (`createSplitNavigator`, NitroUI 0.3.0) `sidebarWidth`. Undefined when no
 * vertical fold crosses a window wide enough for two columns, so the navigator keeps its default.
 */
export function foldSidebarWidth(layout: WindowLayout, options: { minimum?: number } = {}): number | undefined {
  if (!layout.hinge || layout.foldOrientation !== "vertical" || !layout.isSpanning) return undefined;
  if (layout.widthSizeClass === "compact" && !layout.isSeparating) return undefined;
  const width = verticalPaneFrames(layout)?.[0].width ?? 0;
  return width >= (options.minimum ?? 280) ? width : undefined;
}
