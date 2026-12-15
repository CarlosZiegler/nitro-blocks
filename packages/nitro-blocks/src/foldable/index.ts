/**
 * Fold-aware layout for foldables and iPhone Duo. Requires the `nitro-blocks-foldable` native module,
 * which reports the window's size classes, posture and fold.
 */
export { FoldAwareSplit, useFoldSplit } from "./fold-aware-split";
export type {
  FoldAwareSplitPaneProps,
  FoldAwareSplitProps,
  FoldSplitChangeDetails,
  FoldSplitChangeReason,
} from "./fold-aware-split";
export { TabletopLayout, useTabletopFolded } from "./tabletop-layout";
export type { TabletopLayoutProps, TabletopSlotProps } from "./tabletop-layout";
export {
  FoldSafeContainer,
  FoldSafeOverlays,
  FoldToolbarDock,
  useAdaptiveColumns,
  useAdaptiveGridPanes,
  useFoldSafeSheetDetents,
  useFoldSidebarWidth,
  useToolbarDock,
} from "./fold-safe";
export type { FoldSafeContainerProps, FoldSafeOverlaysProps, FoldToolbarDockProps } from "./fold-safe";
export {
  adaptiveColumns,
  adaptiveGridPanes,
  defaultAdaptiveColumns,
  foldOverlayInsets,
  foldOverlayRegion,
  foldSafePadding,
  foldSafeSheetDetents,
  foldSidebarWidth,
  foldSplitLayout,
  overlayPane,
  toLocal,
  toolbarDock,
} from "./geometry";
export type {
  AdaptiveColumns,
  AdaptiveGridPane,
  CompactPane,
  FoldSafeOptions,
  FoldSplitLayout,
  FoldSplitMode,
  FoldSplitOptions,
  FoldSplitReason,
  OverlayPane,
  ToolbarDock,
} from "./geometry";
export { useWindowFrame, type WindowMeasurable } from "./use-window-frame";
export { useOverlayInsets, useOverlayRegion, type OverlayInsets, type OverlayRegion } from "../native/presentation/overlay-region";
