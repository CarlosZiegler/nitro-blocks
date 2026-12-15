import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ViewControllerContext, type ViewRef } from "nitro-ui-renderer";
import { action, useAgentControl } from "../../agent";
import type { Controller } from "../../core";
import type { NativeScrollBridge } from "../../native/reorder/scroll-bridge-host";
import {
  createGrid,
  createGridMeasure,
  gridColumns,
  gridRowKey,
  gridRows,
  type GridActions,
  type GridRangeDetails,
  type GridVisibleRange,
} from "./primitive";

export type GridControl = {
  /** Fixed number of columns. Without it the grid fits as many as `minItemWidth` allows. */
  columns?: number;
  /** Narrowest item when the grid picks its own column count. Defaults to 96 points. */
  minItemWidth?: number;
  /** Points between columns and between rows. */
  spacing: number;
  /** Horizontal content padding, which the column count leaves out. */
  inset: number;
  /** The grid's spoken and agent name. */
  label: string;
  onVisibleRangeChange?(range: GridVisibleRange, details: GridRangeDetails): void;
  api?: Controller<GridActions>;
  agentId?: string;
  /** False keeps the grid out of the agent registry, when a reorderable grid registers itself. */
  discoverable?: boolean;
};

function isKeyArgument(input: unknown): input is { key: string } {
  return typeof input === "object" && input !== null && typeof (input as { key?: unknown }).key === "string";
}

/**
 * Columns, rows, scrolling to a key and the visible range for a grid over a recycled `List`.
 * Rows register their views so the visible range comes from what is on screen; a resize keeps
 * the first visible item at the top.
 */
export function useGridControl(keys: readonly string[], control: GridControl, bridge: RefObject<NativeScrollBridge | null>) {
  const [width, setWidth] = useState(0);
  const columns = gridColumns(width - control.inset, control);
  const latest = useRef({ keys, columns, control });
  useLayoutEffect(() => {
    latest.current = { keys, columns, control };
  });
  const [model] = useState(() =>
    createGrid(() => ({
      keys: latest.current.keys,
      columns: latest.current.columns,
      onVisibleRangeChange: latest.current.control.onVisibleRangeChange,
    })),
  );
  const rows = useMemo(() => gridRows(keys, columns), [keys, columns]);
  const [measure] = useState(() =>
    createGridMeasure({
      model,
      viewport: () => bridge.current?.getFrameInWindow(),
      defer: queueMicrotask,
      later: (run) => setTimeout(run, 16),
    }),
  );
  const [anchor, setAnchor] = useState<{ key: string; alignment: number }>();
  const requests = useRef(0);

  const scrollToRow = useMemo(
    () => (row: number) => {
      // The list keeps an anchor until the person drags; a new alignment asks for it again.
      requests.current += 1;
      setAnchor({ key: gridRowKey(row), alignment: (requests.current % 2) * 1e-6 });
    },
    [],
  );

  const controller = useMemo<GridActions>(
    () => ({
      scrollToKey: (key) => {
        const row = model.rowOf(key);
        if (row < 0) return "unavailable";
        scrollToRow(row);
        return "accepted";
      },
      visibleRange: () => model.visible.getSnapshot(),
    }),
    [model, scrollToRow],
  );
  useLayoutEffect(() => control.api?.attach(controller), [control.api, controller]);

  const actions = useMemo(
    () => ({ scrollToKey: action(isKeyArgument, ({ key }) => controller.scrollToKey(key, "agent")) }),
    [controller],
  );
  useAgentControl(control.agentId, {
    component: "Grid",
    role: "grid",
    get name() {
      return latest.current.control.label;
    },
    get value() {
      return model.visible.getSnapshot().firstKey ?? null;
    },
    actions,
  }, { discoverable: control.discoverable });

  // The content width decides the column count; measure after layout and after every resize.
  const viewController = useContext(ViewControllerContext);
  useLayoutEffect(() => {
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const measure = (attempts = 0) => {
      const frame = bridge.current?.getFrame();
      if (!active) return;
      if (frame && frame.width > 0) {
        if (frame.width !== width) setWidth(frame.width);
      } else if (attempts < 10) {
        // The first layout can land a frame after the commit; try again on the next frames.
        retry = setTimeout(() => measure(attempts + 1), 16);
      }
    };
    measure();
    queueMicrotask(() => measure());
    const subscription = viewController?.addOnSizeChangedListener(() => queueMicrotask(() => measure()));
    return () => {
      active = false;
      if (retry !== undefined) clearTimeout(retry);
      subscription?.remove();
    };
  }, [bridge, viewController, width]);

  // A new column count moves every item to another row: keep the first visible one in view.
  const shownColumns = useRef(columns);
  useLayoutEffect(() => {
    if (shownColumns.current === columns) return;
    shownColumns.current = columns;
    const { firstKey } = model.visible.getSnapshot();
    if (firstKey !== undefined) scrollToRow(model.rowOf(firstKey));
    measure.request("resize");
  }, [columns, model, scrollToRow, measure]);
  // A new width moves rows without changing their count, e.g. a rotation with fixed columns.
  const measuredWidth = useRef(width);
  useEffect(() => {
    if (measuredWidth.current > 0 && measuredWidth.current !== width) measure.request("resize");
    measuredWidth.current = width;
  }, [width, measure]);
  // Rows that keep their index across a data change do not mount again; measure anyway.
  useEffect(() => measure.request("dataChange"), [keys, measure]);

  const onScroll = useMemo(() => () => measure.request("scroll"), [measure]);
  const registerRow = useMemo(() => (index: number, view: ViewRef) => measure.register(index, view), [measure]);
  /** Lets go of a scroll anchor, e.g. before a drag scrolls the grid by itself. */
  const releaseAnchor = useMemo(() => () => setAnchor(undefined), []);
  return {
    model,
    columns,
    rows,
    anchor,
    controller,
    onScroll,
    registerRow,
    releaseAnchor,
    ready: control.columns !== undefined || width > 0,
  };
}
