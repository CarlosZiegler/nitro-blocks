import { expect, test } from "bun:test";
import { resolvePartStyle } from "../src/parts";
import { defaultTokens } from "../src/theme/tokens";
import {
  cellValue,
  clampPage,
  columnAlign,
  compareValues,
  dataTableMetrics,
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
  type DataTableColumn,
} from "../src/components/data-table/primitive";
import { dataTableStyles } from "../src/components/data-table/styles";

type Row = { id: string; name: string; amount: number | null; due?: Date };
const rows: Row[] = [
  { id: "a", name: "Wonka", amount: 30, due: new Date(Date.UTC(2026, 2, 1)) },
  { id: "b", name: "acme", amount: null },
  { id: "c", name: "Globex", amount: 10, due: new Date(Date.UTC(2026, 0, 1)) },
  { id: "d", name: "Acme 2", amount: 30 },
  { id: "e", name: "Acme 10", amount: 20 },
];
const columns: DataTableColumn<Row>[] = [
  { key: "name", header: "Customer", sortable: true },
  { key: "amount", header: "Amount", sortable: true, format: { minimumFractionDigits: 2 } },
  { key: "due", header: "Due", value: (row) => row.due },
];
const ids = (list: readonly Row[]) => list.map((row) => row.id);

test("cells read the row field or the column's reader", () => {
  expect(cellValue(columns[0]!, rows[0]!)).toBe("Wonka");
  expect(cellValue(columns[2]!, rows[2]!)).toEqual(new Date(Date.UTC(2026, 0, 1)));
  expect(formatCell(columns[1]!, rows[0]!, "en-US")).toBe("30.00");
  expect(formatCell(columns[1]!, rows[1]!, "en-US")).toBe("");
  expect(formatCell({ key: "amount", header: "A", format: (value) => `€${String(value)}` }, rows[2]!)).toBe("€10");
});

test("numbers align to the end unless the column says otherwise", () => {
  expect(columnAlign(columns[1]!, rows[0])).toBe("end");
  expect(columnAlign(columns[0]!, rows[0])).toBe("start");
  expect(columnAlign({ ...columns[1]!, align: "center" }, rows[0])).toBe("center");
});

test("sorting is stable, numeric-aware, and keeps empty values last in both directions", () => {
  const byAmountUp = sortRows(rows, columns, { column: "amount", direction: "ascending" });
  expect(ids(byAmountUp)).toEqual(["c", "e", "a", "d", "b"]);
  const byAmountDown = sortRows(rows, columns, { column: "amount", direction: "descending" });
  expect(ids(byAmountDown)).toEqual(["a", "d", "e", "c", "b"]);
  const byName = sortRows(rows, columns, { column: "name", direction: "ascending" });
  expect(ids(byName)).toEqual(["b", "d", "e", "c", "a"]);
  expect(sortRows(rows, columns, undefined)).toBe(rows);
  expect(sortRows(rows, columns, { column: "missing", direction: "ascending" })).toBe(rows);
  expect(compareValues(new Date(1), new Date(2))).toBeLessThan(0);
  expect(compareValues(undefined, "x")).toBe(1);
});

test("a custom compare wins over the value comparison", () => {
  const custom: DataTableColumn<Row>[] = [{ key: "name", header: "Name", compare: (a, b) => a.name.length - b.name.length }];
  expect(ids(sortRows(rows, custom, { column: "name", direction: "descending" }))).toEqual(["e", "c", "d", "a", "b"]);
});

test("a header press cycles ascending, descending, unsorted", () => {
  expect(nextSort(undefined, "name")).toEqual({ column: "name", direction: "ascending" });
  expect(nextSort({ column: "name", direction: "ascending" }, "name")).toEqual({ column: "name", direction: "descending" });
  expect(nextSort({ column: "name", direction: "descending" }, "name")).toBeUndefined();
  expect(nextSort({ column: "name", direction: "descending" }, "amount")).toEqual({ column: "amount", direction: "ascending" });
});

test("flexible columns share spare width, fixed ones keep theirs, and minimums overflow into scrolling", () => {
  const layout: DataTableColumn<Row>[] = [
    { key: "name", header: "N", minWidth: 100, grow: 2 },
    { key: "amount", header: "A", width: 80 },
    { key: "due", header: "D", minWidth: 100 },
  ];
  expect(resolveColumnWidths(layout, 580, 0)).toEqual({ widths: [300, 80, 200], total: 580 });
  expect(resolveColumnWidths(layout, 200, 48)).toEqual({ widths: [100, 80, 100], total: 328 });
  expect(resolveColumnWidths([{ key: "x", header: "X" }], 0).widths).toEqual([dataTableMetrics.minColumnWidth]);
});

test("auto presentation turns into cards below the breakpoint", () => {
  expect(resolvePresentation("auto", 390, 520)).toBe("cards");
  expect(resolvePresentation("auto", 820, 520)).toBe("table");
  expect(resolvePresentation("auto", 0, 520)).toBe("table");
  expect(resolvePresentation("cards", 820, 520)).toBe("cards");
  expect(resolvePresentation("table", 300, 520)).toBe("table");
});

test("paging clamps the page and slices the rows", () => {
  expect(pageCount(0, 10)).toBe(1);
  expect(pageCount(25, 10)).toBe(3);
  expect(pageCount(25, undefined)).toBe(1);
  expect(clampPage(9, 3)).toBe(3);
  expect(clampPage(0, 3)).toBe(1);
  expect(clampPage(Number.NaN, 3)).toBe(1);
  expect(ids(pageRows(rows, 2, 2))).toEqual(["c", "d"]);
  expect(pageRows(rows, 1, undefined)).toBe(rows);
});

test("selection toggles per mode and the header checkbox reports all, some or none", () => {
  expect(toggleSelection("multiple", ["a"], "b")).toEqual(["a", "b"]);
  expect(toggleSelection("multiple", ["a", "b"], "a")).toEqual(["b"]);
  expect(toggleSelection("single", ["a"], "b")).toEqual(["b"]);
  expect(toggleSelection("single", ["a"], "a", true)).toEqual(["a"]);
  const kept = ["a"];
  expect(toggleSelection("none", kept, "b")).toBe(kept);
  expect(toggleSelection("multiple", kept, "a", true)).toBe(kept);
  expect(selectAllState([], ["a", "b"])).toBe(false);
  expect(selectAllState(["a"], ["a", "b"])).toBe("mixed");
  expect(selectAllState(["b", "a"], ["a", "b"])).toBe(true);
  expect(selectAllState(["z"], ["a", "b"])).toBe(false);
});

test("a row is spoken with each column header, skipping empty cells", () => {
  expect(spokenRow(columns.slice(0, 2), rows[0]!, "en-US")).toBe("Customer: Wonka, Amount: 30.00");
  expect(spokenRow(columns.slice(0, 2), rows[1]!, "en-US")).toBe("Customer: acme");
});

test("row heights keep a 44 pt target and grow with Dynamic Type", () => {
  expect(dataTableRowHeight("compact", 20)).toBe(44);
  expect(dataTableRowHeight("standard", 22)).toBe(50);
  expect(dataTableRowHeight("comfortable", 22)).toBe(66);
  expect(dataTableRowHeight("standard", 40)).toBe(68);
});

test("selected rows tint with the accent and striped rows alternate", () => {
  const tokens = defaultTokens.light;
  const state = { density: "standard" as const, selected: false, cards: false, sticky: false, align: "start" as const, odd: true, disabled: false };
  const context = { tokens, variant: "striped" as const, size: "standard" as const, state };
  expect(resolvePartStyle("row", context, dataTableStyles, undefined).style?.background).toBe(tokens.colors.surfaceSecondary);
  const selected = { ...context, state: { ...state, selected: true } };
  expect(resolvePartStyle("row", selected, dataTableStyles, undefined).style?.background).toBe(tokens.colors.accentSoft);
  const custom = resolvePartStyle("row", context, dataTableStyles, { row: () => ({ style: { background: "#000000" } }) });
  expect(custom.style?.background).toBe("#000000");
});
