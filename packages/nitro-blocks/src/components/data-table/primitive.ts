import {
  actionDetails,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
} from "../../core";

export type DataTableAlign = "start" | "center" | "end";
export type DataTableSortDirection = "ascending" | "descending";
export type DataTableSort = { column: string; direction: DataTableSortDirection };
export type DataTableSelectionMode = "none" | "single" | "multiple";
export type DataTableDensity = "compact" | "standard" | "comfortable";
/** `ready` shows rows (or the empty state), `loading` shows placeholders, `error` the error state. */
export type DataTableStatus = "ready" | "loading" | "error";
/** `auto` turns rows into stacked cards when the table is narrower than `cardBreakpoint`. */
export type DataTablePresentation = "auto" | "table" | "cards";
export type DataTableCellValue = string | number | boolean | Date | null | undefined;

export type DataTableColumn<Row> = {
  /** Stable column id, also the default field read from the row. */
  key: string;
  /** The visible header and the name each cell is announced with. */
  header: string;
  /** Fixed width in points. Without it the column takes `minWidth` and shares spare width by `grow`. */
  width?: number;
  /** Narrowest width when the column is flexible. Defaults to 96 points. */
  minWidth?: number;
  /** Share of spare width for a flexible column. Defaults to 1. */
  grow?: number;
  /** Defaults to `end` for numeric values and `start` otherwise. */
  align?: DataTableAlign;
  sortable?: boolean;
  /** Reads the cell's value. Defaults to `row[key]`. */
  value?: (row: Row) => DataTableCellValue;
  /** `Intl.NumberFormat` options for numbers, or a function that returns the cell's text. */
  format?: Intl.NumberFormatOptions | ((value: DataTableCellValue, row: Row) => string);
  /** Orders two rows for this column. Defaults to comparing values: numbers, dates, then text. */
  compare?: (a: Row, b: Row) => number;
};

export type DataTableRowAction = {
  key: string;
  label: string;
  /** SF Symbol shown in the row menu. */
  icon?: string;
  destructive?: boolean;
};

export interface DataTableSortDetails extends ActionDetails {
  readonly column: string;
}

export type DataTableActions = {
  /** Sorts by a column. Without `direction` the column cycles ascending, descending, unsorted. */
  sort(column: string, direction?: DataTableSortDirection, source?: ActionSource): ChangeStatus;
  clearSort(source?: ActionSource): ChangeStatus;
  select(key: string, source?: ActionSource): ChangeStatus;
  deselect(key: string, source?: ActionSource): ChangeStatus;
  /** `touch` plays the selection tick; only a finger on the row or its checkbox passes it. */
  toggleRow(key: string, source?: ActionSource, touch?: boolean): ChangeStatus;
  /** Selects every loaded row in `multiple` mode, preserving other pages with server paging. */
  selectAll(source?: ActionSource): ChangeStatus;
  clearSelection(source?: ActionSource): ChangeStatus;
  setPage(page: number, source?: ActionSource): ChangeStatus;
  nextPage(source?: ActionSource): ChangeStatus;
  previousPage(source?: ActionSource): ChangeStatus;
  pressRow(key: string, source?: ActionSource): ActionStatus;
  rowAction(key: string, action: string, source?: ActionSource): ActionStatus;
  /** Scrolls to a row after its page commits. Returns `requested` if a controlled page must change. */
  scrollToRow(key: string, source?: ActionSource): ChangeStatus;
};

export type DataTableState = {
  density: DataTableDensity;
  /** The row (or header cell) is selected or sorted. */
  selected: boolean;
  /** The table draws stacked cards instead of rows. */
  cards: boolean;
  /** The cell or row sits in the sticky leading column. */
  sticky: boolean;
  align: DataTableAlign;
  /** Row stripes: odd rows. */
  odd: boolean;
  disabled: boolean;
};

export const dataTablePrimitive = definePrimitive<DataTableState, DataTableActions>()({
  parts: [
    "root",
    "header",
    "headerCell",
    "headerText",
    "sortIndicator",
    "row",
    "cell",
    "cellText",
    "selection",
    "card",
    "cardTitle",
    "cardField",
    "cardLabel",
    "cardValue",
    "footer",
    "pagination",
    "status",
  ],
});

/** The value a cell shows, read through `column.value` or the row's field. */
export function cellValue<Row>(column: DataTableColumn<Row>, row: Row): DataTableCellValue {
  if (column.value) return column.value(row);
  if (typeof row === "object" && row !== null) return (row as Record<string, unknown>)[column.key] as DataTableCellValue;
  return undefined;
}

const numberFormats = new Map<string, Intl.NumberFormat>();
function numberFormat(locale: string | undefined, options: Intl.NumberFormatOptions | undefined) {
  const id = `${locale ?? ""}|${JSON.stringify(options ?? {})}`;
  let format = numberFormats.get(id);
  if (!format) {
    try {
      format = new Intl.NumberFormat(locale, options);
    } catch {
      format = new Intl.NumberFormat(undefined, options);
    }
    numberFormats.set(id, format);
  }
  return format;
}

/** The text a cell shows. Numbers go through `Intl.NumberFormat` with the column's options. */
export function formatCell<Row>(column: DataTableColumn<Row>, row: Row, locale?: string): string {
  const value = cellValue(column, row);
  if (typeof column.format === "function") return column.format(value, row);
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    return numberFormat(locale, column.format).format(value);
  }
  if (value instanceof Date) {
    try {
      return value.toLocaleDateString(locale);
    } catch {
      return value.toISOString().slice(0, 10);
    }
  }
  return String(value);
}

/** Numbers sit at the end, everything else at the start, unless the column says otherwise. */
export function columnAlign<Row>(column: DataTableColumn<Row>, sample: Row | undefined): DataTableAlign {
  if (column.align) return column.align;
  return sample !== undefined && typeof cellValue(column, sample) === "number" ? "end" : "start";
}

const collator = (() => {
  try {
    return new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  } catch {
    return undefined;
  }
})();

/** Compares two cell values: empty values last, then numbers, dates and booleans, then text. */
export function compareValues(a: DataTableCellValue, b: DataTableCellValue): number {
  const emptyA = a === null || a === undefined || a === "";
  const emptyB = b === null || b === undefined || b === "";
  if (emptyA || emptyB) return emptyA === emptyB ? 0 : emptyA ? 1 : -1;
  const left = a instanceof Date ? a.getTime() : typeof a === "boolean" ? Number(a) : a;
  const right = b instanceof Date ? b.getTime() : typeof b === "boolean" ? Number(b) : b;
  if (typeof left === "number" && typeof right === "number") return left - right;
  const x = String(left);
  const y = String(right);
  return collator ? collator.compare(x, y) : x < y ? -1 : x > y ? 1 : 0;
}

/**
 * Rows in sort order. The sort is stable, so rows with equal values keep their given order, and
 * empty values stay last in both directions.
 */
export function sortRows<Row>(
  rows: readonly Row[],
  columns: readonly DataTableColumn<Row>[],
  sort: DataTableSort | undefined,
): readonly Row[] {
  if (!sort) return rows;
  const column = columns.find((entry) => entry.key === sort.column);
  if (!column) return rows;
  const sign = sort.direction === "ascending" ? 1 : -1;
  const indexed = rows.map((row, index) => ({ row, index, value: cellValue(column, row) }));
  indexed.sort((a, b) => {
    let result: number;
    if (column.compare) result = column.compare(a.row, b.row) * sign;
    else {
      const emptyA = a.value === null || a.value === undefined || a.value === "";
      const emptyB = b.value === null || b.value === undefined || b.value === "";
      result = emptyA || emptyB ? compareValues(a.value, b.value) : compareValues(a.value, b.value) * sign;
    }
    return result === 0 ? a.index - b.index : result;
  });
  return indexed.map((entry) => entry.row);
}

/** The next sort a header press asks for: ascending, then descending, then unsorted. */
export function nextSort(current: DataTableSort | undefined, column: string): DataTableSort | undefined {
  if (current?.column !== column) return { column, direction: "ascending" };
  return current.direction === "ascending" ? { column, direction: "descending" } : undefined;
}

export const dataTableMetrics = {
  /** Width of a flexible column without `minWidth`. */
  minColumnWidth: 96,
  /** Width of the selection column. */
  selectionWidth: 48,
  /** Width of the row-actions column. */
  actionsWidth: 48,
  /** Below this width `presentation="auto"` shows cards. */
  cardBreakpoint: 520,
  /** Rows above this count reorder without animation, so sorting a large table stays instant. */
  animatedSortLimit: 2000,
  /** Points from the end at which an infinite table asks for more rows. */
  endThreshold: 320,
} as const;

/**
 * The width of each column for a viewport. Fixed columns keep `width`; flexible ones start at
 * `minWidth` and share what is left by `grow`. When the minimums do not fit, the table scrolls.
 */
export function resolveColumnWidths<Row>(
  columns: readonly DataTableColumn<Row>[],
  viewport: number,
  reserved = 0,
): { widths: number[]; total: number } {
  const base = columns.map((column) => column.width ?? column.minWidth ?? dataTableMetrics.minColumnWidth);
  const used = base.reduce((sum, width) => sum + width, reserved);
  const spare = Math.max(0, viewport - used);
  const grows = columns.map((column) => (column.width === undefined ? Math.max(0, column.grow ?? 1) : 0));
  const totalGrow = grows.reduce((sum, grow) => sum + grow, 0);
  const widths = base.map((width, index) =>
    totalGrow > 0 ? Math.floor(width + (spare * (grows[index] ?? 0)) / totalGrow) : width,
  );
  const total = widths.reduce((sum, width) => sum + width, reserved);
  return { widths, total };
}

/** Cards on a narrow table in `auto`, otherwise what the presentation says. */
export function resolvePresentation(presentation: DataTablePresentation, width: number, breakpoint: number) {
  if (presentation === "auto") return width > 0 && width < breakpoint ? "cards" : "table";
  return presentation;
}

export function pageCount(total: number, pageSize: number | undefined) {
  if (!pageSize || pageSize <= 0) return 1;
  return Math.max(1, Math.ceil(total / pageSize));
}

export function clampPage(page: number, pages: number) {
  if (!Number.isFinite(page)) return 1;
  return Math.min(Math.max(1, Math.round(page)), Math.max(1, pages));
}

/** The rows of one page, or every row when the table does not page. */
export function pageRows<Row>(rows: readonly Row[], page: number, pageSize: number | undefined): readonly Row[] {
  if (!pageSize || pageSize <= 0) return rows;
  const start = (page - 1) * pageSize;
  return rows.slice(start, start + pageSize);
}

/** The selection after a row toggles. Single mode replaces it; `none` keeps it. */
export function toggleSelection(
  mode: DataTableSelectionMode,
  selected: readonly string[],
  key: string,
  on?: boolean,
): readonly string[] {
  if (mode === "none") return selected;
  const has = selected.includes(key);
  const turnOn = on ?? !has;
  if (turnOn === has) return selected;
  if (!turnOn) return selected.filter((entry) => entry !== key);
  return mode === "single" ? [key] : [...selected, key];
}

/** The header checkbox: checked when every row is selected, mixed when some are. */
export function selectAllState(selected: readonly string[], keys: readonly string[]): boolean | "mixed" {
  if (keys.length === 0 || selected.length === 0) return false;
  const chosen = new Set(selected);
  let count = 0;
  for (const key of keys) if (chosen.has(key)) count += 1;
  if (count === 0) return false;
  return count === keys.length ? true : "mixed";
}

export function sameKeys(a: readonly string[], b: readonly string[]) {
  return a.length === b.length && a.every((key, index) => key === b[index]);
}

/** A row read as one sentence: each cell with its column header, so the headers are announced. */
export function spokenRow<Row>(columns: readonly DataTableColumn<Row>[], row: Row, locale?: string) {
  return columns
    .map((column) => {
      const text = formatCell(column, row, locale);
      return text ? `${column.header}: ${text}` : undefined;
    })
    .filter(Boolean)
    .join(", ");
}

/** Row and card heights for a density. Rows stay fixed so the list recycles them cheaply. */
export function dataTableRowHeight(
  density: DataTableDensity,
  lineHeight: number,
  minimum = 44,
): number {
  const padding = density === "compact" ? 6 : density === "standard" ? 14 : 22;
  return Math.max(minimum, Math.ceil(lineHeight + padding * 2));
}

export function dataTableCardHeight(fields: number, titleLine: number, fieldLine: number, padding: number, gap: number) {
  return Math.ceil(padding * 2 + titleLine + fields * (fieldLine + gap));
}

/** A change request with its source; `preventDefault()` declines it. */
export function requestChange<Value>(
  disabled: boolean,
  source: ActionSource,
  next: Value,
  handler: ((value: Value, details: ActionDetails) => void) | undefined,
): ActionDetails | "disabled" {
  if (disabled) return "disabled";
  const details = actionDetails(source);
  handler?.(next, details);
  return details;
}
