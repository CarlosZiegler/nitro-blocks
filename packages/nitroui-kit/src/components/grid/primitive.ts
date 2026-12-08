import { definePrimitive, type ActionSource, type ActionStatus } from "../../core";
import { createSnapshotStore } from "../../core/value-store";

/** One record of a grid. `key` comes from the record id, never from its index. */
export type GridItem = { key: string };

/** Indices and keys of the first and last item with any part on screen. Empty grids report -1. */
export type GridVisibleRange = {
  first: number;
  last: number;
  firstKey: string | undefined;
  lastKey: string | undefined;
};
/** Why the visible range changed: the person or a command scrolled, the grid resized, or the items changed. */
export type GridRangeReason = "scroll" | "resize" | "dataChange";
export type GridRangeDetails = { reason: GridRangeReason };

export type GridActions = {
  /** Scrolls until the row holding `key` sits at the top of the grid. */
  scrollToKey(key: string, source?: ActionSource): ActionStatus;
  /** The items on screen now. */
  visibleRange(): GridVisibleRange;
};

export type GridState = {
  /** Number of columns the grid lays out now. */
  columns: number;
};

export const gridPrimitive = definePrimitive<GridState, GridActions>()({
  parts: ["root", "row", "item"],
});

/**
 * Columns for a content width: a fixed `columns` count, or as many as fit at `minItemWidth`
 * with `spacing` between them. Never fewer than one.
 */
export function gridColumns(
  width: number,
  options: { columns?: number; minItemWidth?: number; spacing: number },
): number {
  if (options.columns !== undefined) return Math.max(1, Math.floor(options.columns));
  const minimum = Math.max(1, options.minItemWidth ?? 96);
  if (!(width > 0)) return 1;
  return Math.max(1, Math.floor((width + options.spacing) / (minimum + options.spacing)));
}

/** The keys of each row, in reading order. The last row may be shorter. */
export function gridRows(keys: readonly string[], columns: number): string[][] {
  const rows: string[][] = [];
  for (let start = 0; start < keys.length; start += columns) rows.push(keys.slice(start, start + columns));
  return rows;
}

/** Rows are keyed by position; their cells follow the item keys they hold. */
export function gridRowKey(index: number) {
  return `row:${index}`;
}

/**
 * The grid's one model: it answers which row holds a key, turns visible rows into a range of
 * items, and reports a range change once with its reason. The component, the controller, the
 * agent and the tests use it.
 */
export function createGrid(read: () => {
  keys: readonly string[];
  columns: number;
  onVisibleRangeChange?(range: GridVisibleRange, details: GridRangeDetails): void;
}) {
  const empty: GridVisibleRange = { first: -1, last: -1, firstKey: undefined, lastKey: undefined };
  const visible = createSnapshotStore<GridVisibleRange>(empty);
  return {
    visible,
    /** The row of `key`, or -1 when the grid does not hold it. */
    rowOf(key: string) {
      const { keys, columns } = read();
      const index = keys.indexOf(key);
      return index < 0 ? -1 : Math.floor(index / columns);
    },
    /** Takes the first and last row on screen (inclusive); -1 when none is. */
    showRows(firstRow: number, lastRow: number, reason: GridRangeReason) {
      const { keys, columns, onVisibleRangeChange } = read();
      let range = empty;
      if (firstRow >= 0 && lastRow >= firstRow && keys.length > 0) {
        const first = Math.min(firstRow * columns, keys.length - 1);
        const last = Math.min(lastRow * columns + columns - 1, keys.length - 1);
        range = { first, last, firstKey: keys[first], lastKey: keys[last] };
      }
      const previous = visible.getSnapshot();
      if (
        previous.first === range.first &&
        previous.last === range.last &&
        previous.firstKey === range.firstKey &&
        previous.lastKey === range.lastKey
      ) {
        return;
      }
      visible.set(range);
      onVisibleRangeChange?.(range, { reason });
    },
  };
}

export type GridModel = ReturnType<typeof createGrid>;

type WindowFrame = { x: number; y: number; width: number; height: number };
/** A mounted row: anything that reports its frame in window points. */
export type MeasurableRow = { getFrameInWindow(): WindowFrame };

const reasonRank: Record<GridRangeReason, number> = { scroll: 0, dataChange: 1, resize: 2 };

/**
 * When and how the grid measures what is on screen. Mounting a row, a data change, a resize and a
 * scroll each request a measurement; requests in the same turn run once, with the strongest
 * reason. A measurement that finds rows mounted but none laid out yet tries again a few frames
 * later, so the first range is reported without waiting for a scroll.
 */
export function createGridMeasure(options: {
  model: GridModel;
  viewport(): WindowFrame | undefined;
  /** Runs after the current commit, e.g. `queueMicrotask`. */
  defer(run: () => void): void;
  /** Runs on a later frame, e.g. `setTimeout(run, 16)`. */
  later(run: () => void): void;
}) {
  const rows = new Map<number, MeasurableRow>();
  let pending: GridRangeReason | undefined;
  let retries = 0;

  const measure = (reason: GridRangeReason) => {
    const viewport = options.viewport();
    let first = -1;
    let last = -1;
    if (viewport && viewport.height > 0) {
      for (const [index, row] of rows) {
        const frame = row.getFrameInWindow();
        if (frame.height <= 0) continue;
        if (frame.y >= viewport.y + viewport.height || frame.y + frame.height <= viewport.y) continue;
        first = first < 0 ? index : Math.min(first, index);
        last = Math.max(last, index);
      }
    }
    if (first < 0 && rows.size > 0 && retries < 5) {
      retries += 1;
      options.later(() => request(reason));
      return;
    }
    retries = 0;
    options.model.showRows(first, last, reason);
  };

  const run = () => {
    const reason = pending ?? "scroll";
    pending = undefined;
    measure(reason);
  };

  function request(reason: GridRangeReason) {
    const scheduled = pending !== undefined;
    if (!scheduled || reasonRank[reason] > reasonRank[pending!]) pending = reason;
    if (!scheduled) options.defer(run);
  }

  return {
    request,
    /** Records a mounted row and measures again; the returned function forgets it. */
    register(index: number, row: MeasurableRow) {
      rows.set(index, row);
      request("dataChange");
      return () => {
        if (rows.get(index) === row) rows.delete(index);
      };
    },
  };
}
