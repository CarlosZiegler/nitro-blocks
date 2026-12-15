import type { PartStyles } from "../../parts";
import type { ReorderableListState, reorderableListPrimitive } from "./primitive";

export type ReorderableListPart = (typeof reorderableListPrimitive.parts)[number];
/** One look today; the variant slot keeps the style signature shared with other families. */
export type ReorderableListVariant = "default";
export type ReorderableListSize = "md";
export type ReorderableListStyles = PartStyles<
  ReorderableListPart,
  ReorderableListVariant,
  ReorderableListSize,
  ReorderableListState
>;

export const reorderableListMetrics = {
  /** The handle's touch target. */
  handle: 44,
  /** The drop indicator's thickness. */
  indicator: 3,
  /** Distance from an edge where a drag starts to scroll the list. */
  edgeZone: 64,
  /** Auto-scroll speed at the very edge, in points per second. */
  edgeSpeed: 900,
  /** How long a finger rests on a row before the row lifts, when rows start drags. */
  longPress: 0.45,
} as const;

export const reorderableListStyles: ReorderableListStyles = {
  root: ({ tokens }) => ({ layout: { flex: 1 }, style: { background: tokens.colors.background } }),
  // The dragged item stays in place, faded, until the drop moves it.
  item: ({ tokens, state }) => ({
    layout: state.outlined ? { borderWidth: 1.5 } : undefined,
    style: {
      opacity: state.active ? tokens.opacity.disabled * 0.6 : 1,
      ...(state.outlined ? { borderColor: tokens.colors.accent, cornerRadius: tokens.radius.md, cornerCurve: "continuous" } : {}),
    },
  }),
  handle: () => ({
    layout: {
      width: reorderableListMetrics.handle,
      height: reorderableListMetrics.handle,
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
    },
  }),
  dropIndicator: ({ tokens }) => ({
    layout: { flex: 1 },
    style: { background: tokens.colors.accent, cornerRadius: reorderableListMetrics.indicator / 2 },
  }),
  preview: ({ tokens }) => ({
    style: {
      background: tokens.colors.surface,
      cornerRadius: tokens.radius.md,
      cornerCurve: "continuous",
      opacity: 0.96,
    },
  }),
};
