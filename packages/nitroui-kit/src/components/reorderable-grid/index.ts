import { DropIndicator, Handle, Item } from "../reorderable-list/parts";
import { Root } from "./reorderable-grid";

/**
 * The ReorderableGrid family: a recycled grid whose items a person reorders, with an edit mode.
 * It shares `Item`, `Handle` and `DropIndicator` with `ReorderableList`.
 */
export const ReorderableGrid = { Root, Item, Handle, DropIndicator };

export type { ReorderableGridItemInfo, ReorderableGridProps } from "./reorderable-grid";
export { reorderableGridMetrics } from "./reorderable-grid";
export { createEditMode, reorderableGridPrimitive } from "./primitive";
export type {
  EditModeDetails,
  EditModeModel,
  EditModeOptions,
  EditModeReason,
  ReorderableGridActions,
  ReorderableGridState,
} from "./primitive";
