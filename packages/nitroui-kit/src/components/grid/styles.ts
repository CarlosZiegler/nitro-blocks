import type { PartStyles } from "../../parts";
import type { GridState, gridPrimitive } from "./primitive";

export type GridPart = (typeof gridPrimitive.parts)[number];
/** One look today; the variant slot keeps the style signature shared with other families. */
export type GridVariant = "default";
export type GridSize = "md";
export type GridStyles = PartStyles<GridPart, GridVariant, GridSize, GridState>;

export const gridStyles: GridStyles = {
  root: ({ tokens }) => ({ layout: { flex: 1 }, style: { background: tokens.colors.background } }),
  row: () => ({ layout: { flexDirection: "row", alignItems: "stretch" } }),
  item: () => ({ layout: { flex: 1, minWidth: 0 } }),
};
