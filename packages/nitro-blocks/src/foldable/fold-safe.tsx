import { useMemo, type ReactNode } from "react";
import { useSafeAreaInsets, View, type SharedViewProps, type StyleProps, type ViewRef } from "nitro-ui-renderer";
import { useWindowLayout, type WindowLayout } from "nitro-blocks-foldable";
import { OverlayRegionContext } from "../native/presentation/overlay-region";
import { useTheme } from "../theme";
import {
  adaptiveColumns,
  adaptiveGridPanes,
  foldOverlayRegion,
  foldSafePadding,
  foldSafeSheetDetents,
  foldSidebarWidth,
  toolbarDock,
  type AdaptiveColumns,
  type AdaptiveGridPane,
  type OverlayPane,
  type ToolbarDock,
} from "./geometry";
import { useWindowFrame } from "./use-window-frame";

export type FoldSafeContainerProps = Pick<SharedViewProps, "layout"> & {
  style?: StyleProps;
  /** Which side of a separating fold holds the content. Defaults to `auto`; `none` ignores the fold. */
  pane?: OverlayPane | "none";
  /** Keep content inside the safe area, which on iPhone Duo includes the vertical bar. Defaults to true. */
  safeArea?: boolean;
  /** Keep content off cameras, the Dynamic Island and cutouts. Defaults to true. */
  occlusions?: boolean;
  children?: ReactNode;
};

/**
 * Pads its content onto one side of a separating fold, inside the safe area and clear of occluded
 * regions. Use it for single-column forms, empty states and custom overlays that must never sit
 * across the fold. Without a fold it only applies the safe area.
 */
export function FoldSafeContainer({
  pane = "auto",
  safeArea = true,
  occlusions = true,
  layout,
  style,
  children,
}: FoldSafeContainerProps) {
  const windowLayout = useWindowLayout();
  const insets = useSafeAreaInsets();
  const fallback = useMemo(
    () => ({ x: 0, y: 0, width: windowLayout.windowSize.width, height: windowLayout.windowSize.height }),
    [windowLayout.windowSize],
  );
  const { ref, frame } = useWindowFrame<ViewRef>(fallback, windowLayout);
  const padding = useMemo(
    () => foldSafePadding(frame, windowLayout, { pane, occlusions, safeArea: safeArea ? insets : undefined }),
    [frame, windowLayout, pane, occlusions, safeArea, insets],
  );
  return (
    <View
      ref={ref}
      layout={{
        flex: 1,
        ...layout,
        paddingTop: padding.top,
        paddingLeft: padding.left,
        paddingBottom: padding.bottom,
        paddingRight: padding.right,
      }}
      style={style}
    >
      {children}
    </View>
  );
}

export type FoldSafeOverlaysProps = {
  /** Which side of a separating fold dialogs, action sheets, toasts and popovers use. Defaults to `auto`. */
  pane?: OverlayPane;
  children?: ReactNode;
};

/**
 * Keeps the kit's overlays off a separating fold: custom dialogs (and every Android dialog) center
 * on one side, toasts and popovers stay within it. Mount it once near the root, under the theme.
 * iOS system alerts and sheets already avoid the fold by themselves.
 */
export function FoldSafeOverlays({ pane = "auto", children }: FoldSafeOverlaysProps) {
  const layout = useWindowLayout();
  const region = useMemo(
    () =>
      layout.windowSize.width > 0 && layout.windowSize.height > 0
        ? foldOverlayRegion(layout, pane)
        : undefined,
    [layout, pane],
  );
  return <OverlayRegionContext.Provider value={region}>{children}</OverlayRegionContext.Provider>;
}

/** Grid columns for an undivided window. */
export function useAdaptiveColumns(columns?: AdaptiveColumns): number {
  const compact = columns?.compact;
  const medium = columns?.medium;
  const expanded = columns?.expanded;
  const large = columns?.large;
  const extraLarge = columns?.extraLarge;
  return useWindowLayout((layout) =>
    adaptiveColumns(layout, { compact, medium, expanded, large, extraLarge }),
  );
}

/** Frames and column counts for independent grids on each side of a vertical fold. */
export function useAdaptiveGridPanes(columns?: AdaptiveColumns): readonly AdaptiveGridPane[] {
  const layout = useWindowLayout();
  const { compact, medium, expanded, large, extraLarge } = columns ?? {};
  return useMemo(
    () => adaptiveGridPanes(layout, { compact, medium, expanded, large, extraLarge }),
    [layout, compact, medium, expanded, large, extraLarge],
  );
}

/** Sheet detents clamped below a tabletop fold, for `sheetRouteOptions({ variant: "stepped", detents })`. */
export function useFoldSafeSheetDetents(detents: readonly number[]): number[] {
  const layout = useWindowLayout();
  return useMemo(() => foldSafeSheetDetents(layout, detents), [layout, detents]);
}

/** Where a floating toolbar docks: beside the iPhone Duo vertical bar, otherwise at the bottom. */
export function useToolbarDock(): ToolbarDock {
  return useWindowLayout(toolbarDock);
}

export type FoldToolbarDockProps = {
  /** Points from the safe area. Defaults to the theme's `md` spacing. */
  offset?: number;
  /** Receives the dock edge, so the toolbar can lay its actions in a column beside a vertical bar. */
  children: (dock: ToolbarDock) => ReactNode;
};

/**
 * Positions a floating toolbar (`Toolbar.Root` from `nitro-blocks/glass-surface`): bottom center by
 * default; on iPhone Duo, top of the edge that holds the vertical bar, so it sits beside the system
 * controls instead of under them. Render it as the last child of a screen-filling view.
 */
export function FoldToolbarDock({ offset, children }: FoldToolbarDockProps) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const dock = useToolbarDock();
  const gap = offset ?? tokens.spacing.md;
  const layout =
    dock === "bottom"
      ? { position: "absolute", left: 0, right: 0, bottom: insets.bottom + gap, alignItems: "center" }
      : dock === "left"
        ? { position: "absolute", top: insets.top + gap, left: insets.left + gap, alignItems: "flex-start" }
        : { position: "absolute", top: insets.top + gap, right: insets.right + gap, alignItems: "flex-end" };
  return <View layout={layout as SharedViewProps["layout"]}>{children(dock)}</View>;
}

/** `sidebarWidth` for a split navigator so its divider sits on the fold; undefined keeps the default. */
export function useFoldSidebarWidth(minimum?: number): number | undefined {
  return useWindowLayout((layout) => foldSidebarWidth(layout, { minimum }));
}
