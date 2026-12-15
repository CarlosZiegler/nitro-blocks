import { Root } from "./data-table";

/** The DataTable family: a recycled, sortable, selectable table that turns into cards on narrow screens. */
export const DataTable = { Root };

export type { DataTableProps } from "./data-table";
export type { DataTableControl, DataTableLabels } from "./use-data-table";
export { dataTableStyles, cellPadding } from "./styles";
export type { DataTablePart, DataTableSize, DataTableStyles, DataTableVariant } from "./styles";
export {
  cellValue,
  clampPage,
  columnAlign,
  compareValues,
  dataTableMetrics,
  dataTablePrimitive,
  dataTableRowHeight,
  formatCell,
  nextSort,
  pageCount,
  pageRows,
  resolveColumnWidths,
  resolvePresentation,
  selectAllState,
  sortRows,
  spokenRow,
  toggleSelection,
} from "./primitive";
export type {
  DataTableActions,
  DataTableAlign,
  DataTableCellValue,
  DataTableColumn,
  DataTableDensity,
  DataTablePresentation,
  DataTableRowAction,
  DataTableSelectionMode,
  DataTableSort,
  DataTableSortDirection,
  DataTableState,
  DataTableStatus,
} from "./primitive";
