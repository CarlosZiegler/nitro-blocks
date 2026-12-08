import { describe, expect, test } from "bun:test";
import { nextSort, pageWindow, paginate, searchRows, sortRows } from "../src/components/table-model.ts";

const builds = [
  { id: "a", version: "2.5.0", branch: "main", seconds: 540 },
  { id: "b", version: "2.4.1", branch: "feat/share-sheet", seconds: null },
  { id: "c", version: "2.5.0", branch: "fix/editor-cursor", seconds: 120 },
  { id: "d", version: "2.10.0", branch: "main", seconds: 300 },
];
const text = (row: (typeof builds)[number]) => `${row.version} ${row.branch}`;

describe("table search", () => {
  test("an empty query keeps every row", () => {
    expect(searchRows(builds, "  ", text).map((row) => row.id)).toEqual(["a", "b", "c", "d"]);
  });
  test("every word must match, ignoring case", () => {
    expect(searchRows(builds, "2.5 MAIN", text).map((row) => row.id)).toEqual(["a"]);
    expect(searchRows(builds, "share", text).map((row) => row.id)).toEqual(["b"]);
    expect(searchRows(builds, "nothing", text)).toEqual([]);
  });
});

describe("table sort", () => {
  test("numbers sort numerically and empty values stay last in both directions", () => {
    expect(sortRows(builds, (row) => row.seconds, "asc").map((row) => row.id)).toEqual(["c", "d", "a", "b"]);
    expect(sortRows(builds, (row) => row.seconds, "desc").map((row) => row.id)).toEqual(["a", "d", "c", "b"]);
  });
  test("strings compare with numeric collation and ties keep their order", () => {
    expect(sortRows(builds, (row) => row.version, "asc").map((row) => row.id)).toEqual(["b", "a", "c", "d"]);
  });
  test("a new column starts descending; the same column flips", () => {
    expect(nextSort(null, "started")).toEqual({ key: "started", direction: "desc" });
    expect(nextSort({ key: "started", direction: "desc" }, "started")).toEqual({ key: "started", direction: "asc" });
    expect(nextSort({ key: "started", direction: "asc" }, "duration")).toEqual({ key: "duration", direction: "desc" });
  });
});

describe("table pages", () => {
  const rows = Array.from({ length: 23 }, (_, index) => index + 1);
  test("slices a page and reports the visible range", () => {
    expect(paginate(rows, 3, 10)).toEqual({ rows: [21, 22, 23], page: 3, pageCount: 3, first: 21, last: 23, total: 23 });
  });
  test("clamps a page past the end, and an empty result has one empty page", () => {
    expect(paginate(rows, 9, 10).page).toBe(3);
    expect(paginate([], 2, 10)).toEqual({ rows: [], page: 1, pageCount: 1, first: 0, last: 0, total: 0 });
  });
  test("page buttons show the ends and a window around the current page", () => {
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
    expect(pageWindow(1, 10)).toEqual([1, 2, null, 10]);
  });
});
