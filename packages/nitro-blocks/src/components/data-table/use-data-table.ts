import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { action, noArgs, useAgentControl } from "../../agent";
import {
  activate,
  useSettleChange,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
  type Controller,
} from "../../core";
import { createValueStore, useValueSnapshot } from "../../core/value-store";
import { selectionChanged } from "../../native/actions/haptics";
import { announce } from "../../native/semantics/service";
import {
  clampPage,
  formatCell,
  nextSort,
  pageCount,
  pageRows,
  selectAllState,
  sortRows,
  toggleSelection,
  type DataTableActions,
  type DataTableColumn,
  type DataTableRowAction,
  type DataTableSelectionMode,
  type DataTableSort,
  type DataTableSortDirection,
} from "./primitive";

/**
 * The words the table speaks and shows around its data. They come from the app's string
 * catalog in the person's language: the kit ships no English defaults.
 */
export type DataTableLabels = {
  /** Spoken value of a header sorted ascending, e.g. "Sorted ascending". */
  sortedAscending: string;
  sortedDescending: string;
  /** Hint of a sortable header, e.g. "Sorts the table". */
  sortHint: string;
  /** Announced after a person sorts, e.g. "Sorted by Amount, descending". */
  sortAnnouncement(header: string, direction: DataTableSortDirection | undefined): string;
  /** Name of a row's checkbox, e.g. "Select Acme". */
  selectRow(row: string): string;
  /** Name of the header checkbox. */
  selectAll: string;
  /** Spoken for the header checkbox when some rows are selected. */
  someSelected: string;
  /** Hint of a row, e.g. "Row 3 of 120". */
  rowPosition(position: number, total: number): string;
  /** Spoken while placeholder rows show and on the loader below the last row. */
  loading: string;
  emptyTitle: string;
  emptyDescription?: string;
  errorTitle: string;
  errorDescription?: string;
  retry: string;
  /** Page indicator, e.g. "Page 2 of 8". */
  page(page: number, pages: number): string;
  previousPage: string;
  nextPage: string;
  /** Name of a row's action menu, e.g. "Actions for Acme". */
  rowActions(row: string): string;
  cancel: string;
};

export type DataTableControl<Row> = {
  /** The table's spoken and agent name. */
  label: string;
  labels: DataTableLabels;
  columns: readonly DataTableColumn<Row>[];
  rows: readonly Row[];
  /** A record id, never an index: selection, actions and animation follow it. */
  rowKey(row: Row): string;
  /** What a row is called in names and menus. Defaults to the first column's text. */
  rowLabel?(row: Row): string;
  /** Number and date formatting locale. Defaults to the device locale. */
  locale?: string;
  disabled?: boolean;
  sort?: DataTableSort | null;
  defaultSort?: DataTableSort;
  onSortChange?(sort: DataTableSort | null, details: ActionDetails): void;
  /** The app sorts `rows` itself, e.g. on a server; the table only reports the requested sort. */
  manualSorting?: boolean;
  selectionMode?: DataTableSelectionMode;
  selectedKeys?: readonly string[];
  defaultSelectedKeys?: readonly string[];
  onSelectionChange?(keys: readonly string[], details: ActionDetails): void;
  /** Rows per page. Without it the table scrolls through every row. */
  pageSize?: number;
  page?: number;
  defaultPage?: number;
  onPageChange?(page: number, details: ActionDetails): void;
  /** With `pageSize`, the total row count when the app loads one page at a time. */
  totalRows?: number;
  onRowPress?(row: Row, details: ActionDetails): void;
  rowActions?: readonly DataTableRowAction[] | ((row: Row) => readonly DataTableRowAction[]);
  onRowAction?(row: Row, action: string, details: ActionDetails): void;
  api?: Controller<DataTableActions>;
  agentId?: string;
};

function isKey(input: unknown): input is { key: string } {
  return typeof input === "object" && input !== null && typeof (input as { key?: unknown }).key === "string";
}
function isSortArgs(input: unknown): input is { column: string; direction?: DataTableSortDirection } {
  if (typeof input !== "object" || input === null) return false;
  const value = input as Record<string, unknown>;
  return (
    typeof value.column === "string" &&
    (value.direction === undefined || value.direction === "ascending" || value.direction === "descending")
  );
}
function isPage(input: unknown): input is { page: number } {
  return typeof input === "object" && input !== null && typeof (input as { page?: unknown }).page === "number";
}
function isRowAction(input: unknown): input is { key: string; action: string } {
  return isKey(input) && typeof (input as { action?: unknown }).action === "string";
}

export function actionsFor<Row>(control: Pick<DataTableControl<Row>, "rowActions">, row: Row) {
  const { rowActions } = control;
  if (!rowActions) return [];
  return typeof rowActions === "function" ? rowActions(row) : rowActions;
}

/**
 * Sort, selection, paging, controller and agent registration for a data table. A header press,
 * a VoiceOver action, `api` and the agent all go through the same actions with their source.
 */
export function useDataTable<Row>(control: DataTableControl<Row>, onScrollTo: (key: string) => void) {
  const latest = useRef(control);
  useLayoutEffect(() => {
    latest.current = control;
  });
  const read = () => latest.current;
  const settle = useSettleChange();
  const [scrollRequest, setScrollRequest] = useState<{ key: string }>();

  const [stores] = useState(() => ({
    sort: createValueStore<DataTableSort | null>(
      () => ({
        value: read().sort,
        defaultValue: read().defaultSort ?? null,
        disabled: read().disabled,
        onValueChange: read().onSortChange,
      }),
      null,
    ),
    selection: createValueStore<readonly string[]>(
      () => ({
        value: read().selectedKeys,
        defaultValue: read().defaultSelectedKeys,
        disabled: read().disabled || (read().selectionMode ?? "none") === "none",
        onValueChange: read().onSelectionChange,
      }),
      [],
    ),
    page: createValueStore<number>(
      () => ({
        value: read().page,
        defaultValue: read().defaultPage ?? 1,
        disabled: read().disabled,
        onValueChange: read().onPageChange,
      }),
      1,
    ),
  }));

  const localSort = useValueSnapshot(stores.sort.snapshot);
  const localSelection = useValueSnapshot(stores.selection.snapshot);
  const localPage = useValueSnapshot(stores.page.snapshot);
  const sort = control.sort === undefined ? localSort : control.sort;
  const selected = control.selectedKeys ?? localSelection;

  const sorted = useMemo(
    () => (control.manualSorting ? control.rows : sortRows(control.rows, control.columns, sort ?? undefined)),
    [control.rows, control.columns, control.manualSorting, sort],
  );
  const total = control.totalRows ?? sorted.length;
  const pages = pageCount(total, control.pageSize);
  const page = clampPage(control.page ?? localPage, pages);
  // When the app hands over one page at a time (`totalRows`), `rows` already is that page.
  const visible = useMemo(
    () => (control.totalRows === undefined ? pageRows(sorted, page, control.pageSize) : sorted),
    [sorted, page, control.pageSize, control.totalRows],
  );
  // `rowKey` is often an inline function; keys follow the rows, not the function's identity.
  const visibleKeys = useMemo(() => visible.map((row) => latest.current.rowKey(row)), [visible]);
  const allKeys = useMemo(() => sorted.map((row) => latest.current.rowKey(row)), [sorted]);
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const visibleRows = useRef(visible);
  useLayoutEffect(() => {
    visibleRows.current = visible;
  });
  useLayoutEffect(() => {
    if (!scrollRequest) return;
    setScrollRequest(undefined);
    if (visibleKeys.includes(scrollRequest.key)) onScrollTo(scrollRequest.key);
  }, [scrollRequest, visibleKeys, onScrollTo]);

  const model = useMemo(() => {
    const current = () => read();
    const rowFor = (key: string) => current().rows.find((row) => current().rowKey(row) === key);
    const labelFor = (row: Row) => {
      const { rowLabel, columns, locale } = current();
      if (rowLabel) return rowLabel(row);
      const first = columns[0];
      return first ? formatCell(first, row, locale) : "";
    };
    const sortNow = () => (current().sort === undefined ? stores.sort.snapshot.getSnapshot() : current().sort) ?? null;
    const sortFor = (column: string, direction?: DataTableSortDirection): DataTableSort | null =>
      direction ? { column, direction } : (nextSort(sortNow() ?? undefined, column) ?? null);
    const sortTo = (next: DataTableSort | null, source: ActionSource): ChangeStatus => {
      const { columns } = current();
      if (next && !columns.some((column) => column.key === next.column && column.sortable)) return "unavailable";
      const status = stores.sort.change(next, source);
      if (status !== "accepted" || source !== "user") return status;
      selectionChanged();
      const header = columns.find((column) => column.key === next?.column)?.header;
      if (header) announce(current().labels.sortAnnouncement(header, next?.direction));
      return status;
    };
    // Only a touch plays the selection tick; VoiceOver, the agent and the API change silently.
    const setSelection = (next: readonly string[], source: ActionSource, touch = false): ChangeStatus => {
      const status = stores.selection.change(next, source);
      if (status === "accepted" && touch) selectionChanged();
      return status;
    };
    const selection = () => current().selectedKeys ?? stores.selection.snapshot.getSnapshot();
    const selectAll = (on: boolean, source: ActionSource): ChangeStatus => {
      const { selectionMode = "none", rows, rowKey, totalRows } = current();
      if (selectionMode !== "multiple") return "unavailable";
      const keys = new Set(rows.map((row) => rowKey(row)));
      const selected = selection();
      if (!on) return setSelection(totalRows === undefined ? [] : selected.filter((key) => !keys.has(key)), source);
      return setSelection(totalRows === undefined ? [...keys] : [...new Set([...selected, ...keys])], source);
    };
    const toggle = (key: string, on: boolean | undefined, source: ActionSource, touch = false): ChangeStatus => {
      const mode = current().selectionMode ?? "none";
      if (mode === "none") return "unavailable";
      if (!rowFor(key)) return "unavailable";
      const before = selection();
      const next = toggleSelection(mode, before, key, on);
      if (next === before) return "accepted";
      return setSelection(next, source, touch);
    };
    const pagesNow = () => {
      const { totalRows, rows, pageSize } = current();
      return pageCount(totalRows ?? rows.length, pageSize);
    };
    const pageNow = () => clampPage(current().page ?? stores.page.snapshot.getSnapshot(), pagesNow());
    const turnTo = (next: number, source: ActionSource): ChangeStatus => {
      if (!current().pageSize) return "unavailable";
      const target = clampPage(next, pagesNow());
      if (target === pageNow()) return "accepted";
      return stores.page.change(target, source);
    };
    const actions: DataTableActions = {
      sort: (column, direction, source = "api") => sortTo(sortFor(column, direction), source),
      clearSort: (source = "api") => sortTo(null, source),
      select: (key, source = "api") => toggle(key, true, source),
      deselect: (key, source = "api") => toggle(key, false, source),
      toggleRow: (key, source = "api", touch = false) => toggle(key, undefined, source, touch),
      selectAll: (source = "api") => selectAll(true, source),
      clearSelection: (source = "api") => {
        if ((current().selectionMode ?? "none") === "none") return "unavailable";
        return setSelection([], source);
      },
      setPage: (next, source = "api") => turnTo(next, source),
      nextPage: (source = "api") => turnTo(pageNow() + 1, source),
      previousPage: (source = "api") => turnTo(pageNow() - 1, source),
      pressRow: (key, source = "api"): ActionStatus => {
        const row = rowFor(key);
        if (!row) return "unavailable";
        const handler = current().onRowPress;
        return activate(current().disabled ?? false, source, handler && ((details) => handler(row, details)));
      },
      rowAction: (key, name, source = "api"): ActionStatus => {
        const row = rowFor(key);
        if (!row) return "unavailable";
        const entry = actionsFor(current(), row).find((item) => item.key === name);
        if (!entry) return "unavailable";
        const handler = current().onRowAction;
        return activate(current().disabled ?? false, source, handler && ((details) => handler(row, name, details)));
      },
      scrollToRow: (key, source = "api") => {
        const { disabled, rows, rowKey, pageSize, totalRows, manualSorting, columns } = current();
        if (disabled) return "disabled";
        const pagedLocally = totalRows === undefined && pageSize !== undefined && pageSize > 0;
        const order = pagedLocally && !manualSorting ? sortRows(rows, columns, sortNow() ?? undefined) : rows;
        const index = order.findIndex((row) => rowKey(row) === key);
        if (index < 0) return "unavailable";
        const status = pagedLocally ? turnTo(Math.floor(index / pageSize) + 1, source) : "accepted";
        if (status === "accepted" || status === "requested") setScrollRequest({ key });
        return status;
      },
    };
    const selectionFor = (key: string, on: boolean) =>
      toggleSelection(current().selectionMode ?? "none", selection(), key, on);
    return { actions, labelFor, rowFor, sortNow, sortFor, selection, selectionFor, selectAll };
    // The stores and the latest-props reader are stable for the component's life.
  }, [stores]);

  useLayoutEffect(() => control.api?.attach(model.actions), [control.api, model]);

  const agentActions = useMemo(() => {
    const { actions } = model;
    const confirmFor = ({ key, action: name }: { key: string; action: string }) => {
      const row = model.rowFor(key);
      if (!row) return undefined;
      const entry = actionsFor(read(), row).find((item) => item.key === name);
      return entry?.destructive
        ? { message: `${entry.label}: ${model.labelFor(row)}`, approveLabel: entry.label, cancelLabel: read().labels.cancel }
        : undefined;
    };
    const shownSort = () => JSON.stringify(model.sortNow());
    const shownSelection = () => model.selection().join("\n");
    return {
      sort: action(isSortArgs, ({ column, direction }, source) => {
        const requested = JSON.stringify(model.sortFor(column, direction));
        return settle(actions.sort(column, direction, source), requested, shownSort);
      }),
      clearSort: action(noArgs, (_, source) => actions.clearSort(source)),
      select: action(isKey, ({ key }, source) => {
        const requested = model.selectionFor(key, true).join("\n");
        return settle(actions.select(key, source), requested, shownSelection);
      }),
      deselect: action(isKey, ({ key }, source) => {
        const requested = model.selectionFor(key, false).join("\n");
        return settle(actions.deselect(key, source), requested, shownSelection);
      }),
      selectAll: action(noArgs, (_, source) => actions.selectAll(source)),
      clearSelection: action(noArgs, (_, source) => actions.clearSelection(source)),
      setPage: action(isPage, ({ page: next }, source) => actions.setPage(next, source)),
      pressRow: action(isKey, ({ key }, source) => actions.pressRow(key, source)),
      rowAction: action(isRowAction, ({ key, action: name }, source) => actions.rowAction(key, name, source), confirmFor),
      scrollToRow: action(isKey, ({ key }, source) => settle(actions.scrollToRow(key, source), key, () =>
        visibleRows.current.some((row) => read().rowKey(row) === key) ? key : undefined,
      )),
    };
  }, [model, settle]);

  useAgentControl(control.agentId, {
    component: "DataTable",
    role: "table",
    get name() {
      return latest.current.label;
    },
    get value() {
      const active = model.sortNow();
      return active ? `${active.column} ${active.direction}` : null;
    },
    get state() {
      return { disabled: latest.current.disabled ?? false };
    },
    get options() {
      // The rows on screen or on this page, capped so a large table keeps snapshots small.
      return visibleRows.current.slice(0, 100).map((row) => ({
        key: latest.current.rowKey(row),
        name: model.labelFor(row),
      }));
    },
    actions: agentActions,
  });
  return {
    model,
    sort: sort ?? undefined,
    selected,
    selectedSet,
    page,
    pages,
    visible,
    visibleKeys,
    allState: selectAllState(selected, allKeys),
  };
}
