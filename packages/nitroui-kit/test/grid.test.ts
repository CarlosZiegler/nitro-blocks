import { expect, test } from "bun:test";
import {
  createGrid,
  createGridMeasure,
  gridColumns,
  gridRows,
  type GridRangeDetails,
  type GridVisibleRange,
} from "../src/components/grid/primitive";
import { createEditMode, type EditModeDetails } from "../src/components/reorderable-grid/primitive";

test("grid columns come from a fixed count or from the minimum item width", () => {
  expect(gridColumns(390, { columns: 4, spacing: 12 })).toBe(4);
  expect(gridColumns(0, { columns: 3.7, spacing: 12 })).toBe(3);
  expect(gridColumns(350, { minItemWidth: 76, spacing: 12 })).toBe(4);
  expect(gridColumns(800, { minItemWidth: 76, spacing: 12 })).toBe(9);
  expect(gridColumns(40, { minItemWidth: 76, spacing: 12 })).toBe(1);
  expect(gridColumns(0, { spacing: 12 })).toBe(1);
});

test("grid rows keep reading order and a short last row", () => {
  expect(gridRows(["a", "b", "c", "d", "e"], 2)).toEqual([["a", "b"], ["c", "d"], ["e"]]);
  expect(gridRows([], 3)).toEqual([]);
});

test("the visible range reports once per change with its reason and keys", () => {
  const events: [GridVisibleRange, GridRangeDetails][] = [];
  const state = { keys: ["a", "b", "c", "d", "e", "f", "g"], columns: 3 };
  const grid = createGrid(() => ({ ...state, onVisibleRangeChange: (range, details) => events.push([range, details]) }));
  expect(grid.rowOf("e")).toBe(1);
  expect(grid.rowOf("missing")).toBe(-1);
  grid.showRows(0, 1, "scroll");
  grid.showRows(0, 1, "scroll");
  grid.showRows(1, 2, "scroll");
  state.columns = 4;
  grid.showRows(0, 1, "resize");
  grid.showRows(-1, -1, "dataChange");
  expect(events.map(([range, { reason }]) => [range.firstKey, range.lastKey, range.first, range.last, reason])).toEqual([
    ["a", "f", 0, 5, "scroll"],
    ["d", "g", 3, 6, "scroll"],
    ["a", "g", 0, 6, "resize"],
    [undefined, undefined, -1, -1, "dataChange"],
  ]);
  expect(grid.visible.getSnapshot().first).toBe(-1);
});

test("edit mode changes once per request with source and reason, and the owner can refuse", () => {
  const changes: [boolean, string, string][] = [];
  let refuse = false;
  const options = {
    onEditingChange(editing: boolean, details: EditModeDetails) {
      if (refuse) details.preventDefault();
      changes.push([editing, details.source, details.reason]);
    },
  };
  const edit = createEditMode(() => options);
  expect(edit.set(true, "user", "longPress")).toBe("accepted");
  expect(edit.set(true, "agent", "command")).toBe("accepted");
  refuse = true;
  expect(edit.set(false, "api", "command")).toBe("refused");
  expect(edit.get()).toBe(true);
  expect(changes).toEqual([
    [true, "user", "longPress"],
    [false, "api", "command"],
  ]);
  const controlled = createEditMode(() => ({ editing: false, onEditingChange() {} }));
  expect(controlled.set(true, "agent", "command")).toBe("requested");
});

test("the first visible range is reported once rows mount and lay out, without a scroll", () => {
  const events: [number, number, string][] = [];
  const grid = createGrid(() => ({
    keys: ["a", "b", "c", "d", "e", "f", "g", "h"],
    columns: 2,
    onVisibleRangeChange: (range, { reason }) => events.push([range.first, range.last, reason]),
  }));
  const deferred: (() => void)[] = [];
  const later: (() => void)[] = [];
  const flush = (queue: (() => void)[]) => {
    for (const run of queue.splice(0)) run();
  };
  const viewport = { x: 0, y: 100, width: 300, height: 250 };
  const measure = createGridMeasure({
    model: grid,
    viewport: () => viewport,
    defer: (run) => deferred.push(run),
    later: (run) => later.push(run),
  });
  // Rows mount before the layout pass gives them frames.
  const frames = new Map<number, { x: number; y: number; width: number; height: number }>();
  const row = (index: number) => ({ getFrameInWindow: () => frames.get(index) ?? { x: 0, y: 0, width: 0, height: 0 } });
  for (const index of [0, 1, 2, 3]) measure.register(index, row(index));
  expect(deferred).toHaveLength(1);
  flush(deferred);
  expect(events).toEqual([]);
  expect(later).toHaveLength(1);
  // The layout lands a frame later; rows 0–2 cross the viewport, row 3 sits below it.
  for (const index of [0, 1, 2, 3]) frames.set(index, { x: 0, y: 100 + index * 100, width: 300, height: 100 });
  flush(later);
  flush(deferred);
  expect(events).toEqual([[0, 5, "dataChange"]]);
  expect(grid.visible.getSnapshot().firstKey).toBe("a");

  // A resize and a scroll in the same turn measure once, as a resize.
  for (const index of [0, 1, 2, 3]) frames.set(index, { x: 0, y: index * 100 - 100, width: 300, height: 100 });
  measure.request("scroll");
  measure.request("resize");
  expect(deferred).toHaveLength(1);
  flush(deferred);
  expect(events.at(-1)).toEqual([4, 7, "resize"]);
});
