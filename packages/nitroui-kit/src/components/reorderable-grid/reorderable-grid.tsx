import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { EdgeInsets, RefreshControl, SharedViewProps } from "nitro-ui-renderer";
import { action, noArgs } from "../../agent";
import type { Controller } from "../../core";
import { useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import type { NativeScrollBridge } from "../../native/reorder/scroll-bridge-host";
import { usePartStyles } from "../../parts";
import { useTheme } from "../../theme";
import type { GridActions, GridRangeDetails, GridVisibleRange } from "../grid/primitive";
import { GridRows } from "../grid/rows";
import { gridStyles } from "../grid/styles";
import { useGridControl } from "../grid/use-grid";
import { ItemContext } from "../reorderable-list/context";
import { DropIndicator } from "../reorderable-list/parts";
import { isMoveKey, type ReorderableItem } from "../reorderable-list/primitive";
import { InstanceProvider } from "../reorderable-list/reorderable-list";
import { reorderableListStyles, type ReorderableListStyles } from "../reorderable-list/styles";
import { ReorderSurface } from "../reorderable-list/surface";
import { useReorderControl, type ReorderControl } from "../reorderable-list/use-reorderable-list";
import { createEditMode, type EditModeOptions, type ReorderableGridActions } from "./primitive";

export type ReorderableGridItemInfo = {
  index: number;
  /** True for the copy that floats under the finger during a drag. */
  preview: boolean;
  editing: boolean;
};

export type ReorderableGridProps<Item extends ReorderableItem> = Omit<ReorderControl<Item>, "api"> &
  EditModeOptions &
  Pick<SharedViewProps, "layout"> & {
    /** Returns a `ReorderableGrid.Item` for the record, for recycled cells and for the drag preview. */
    renderItem(item: Item, info: ReorderableGridItemInfo): ReactNode;
    /** Height of every item in points. */
    itemHeight: number;
    /** Fixed number of columns. Without it the grid fits as many as `minItemWidth` allows. */
    columns?: number;
    /** Narrowest item when the grid picks its own column count. Defaults to 96 points. */
    minItemWidth?: number;
    /** Points between items. Defaults to the theme's `md` spacing. */
    spacing?: number;
    /** Rock items in edit mode. Defaults to true; reduced motion shows an outline instead. */
    jiggle?: boolean;
    /** Non-reorderable content above the first row. */
    header?: ReactNode;
    footer?: ReactNode;
    contentPadding?: Partial<EdgeInsets>;
    refreshControl?: RefreshControl;
    onVisibleRangeChange?(range: GridVisibleRange, details: GridRangeDetails): void;
    api?: Controller<ReorderableGridActions>;
    styles?: ReorderableListStyles;
  };

/** A resting finger lifts an item (and turns edit mode on); in edit mode a short rest is enough. */
export const reorderableGridMetrics = { pressToLift: 0.5, pressWhileEditing: 0.15 } as const;

/**
 * A recycled grid whose items a person reorders. A long press lifts an item and turns edit mode
 * on; in edit mode a short rest lifts any item and the items rock (or show an outline when motion
 * is reduced). Moves, events, assistive actions and agent actions are those of `ReorderableList`.
 */
function Root<Item extends ReorderableItem>({
  renderItem,
  itemHeight,
  columns,
  minItemWidth,
  spacing: spacingProp,
  jiggle = true,
  header,
  footer,
  contentPadding,
  refreshControl,
  onVisibleRangeChange,
  editing: editingProp,
  defaultEditing,
  onEditingChange,
  api,
  styles,
  layout,
  ...control
}: ReorderableGridProps<Item>) {
  const { tokens, reducedMotion } = useTheme();
  const spacing = spacingProp ?? tokens.spacing.md;
  const disabled = control.disabled ?? false;

  const latestEdit = useRef<EditModeOptions>({ editing: editingProp, defaultEditing, disabled, onEditingChange });
  useLayoutEffect(() => {
    latestEdit.current = { editing: editingProp, defaultEditing, disabled, onEditingChange };
  });
  const [edit] = useState(() => createEditMode(() => latestEdit.current));
  const localEditing = useValueSnapshot(edit.snapshot);
  const editing = editingProp ?? localEditing;
  const settle = useSettleChange();
  const gridActions = useRef<GridActions | undefined>(undefined);

  const extraActions = useMemo(
    () => ({
      enterEditMode: action(noArgs, (_, source) => settle(edit.set(true, source, "command"), true, edit.get)),
      exitEditMode: action(noArgs, (_, source) => settle(edit.set(false, source, "command"), false, edit.get)),
      scrollToKey: action(isMoveKey, ({ key }, source) => gridActions.current?.scrollToKey(key, source) ?? "unavailable"),
    }),
    [edit, settle],
  );
  const state = useReorderControl(control, { component: "ReorderableGrid", role: "grid", actions: extraActions });
  const { model, order, session, accessibilityActions } = state;

  const bridge = useRef<NativeScrollBridge>(null);
  const inset = (contentPadding?.left ?? 0) + (contentPadding?.right ?? 0);
  const grid = useGridControl(
    order,
    { columns, minItemWidth, spacing, inset, label: control.label, onVisibleRangeChange, discoverable: false },
    bridge,
  );
  useLayoutEffect(() => {
    gridActions.current = grid.controller;
  }, [grid.controller]);

  const controller = useMemo<ReorderableGridActions>(
    () => ({
      ...state.controller,
      enterEditMode: (source = "api") => edit.set(true, source, "command"),
      exitEditMode: (source = "api") => edit.set(false, source, "command"),
      scrollToKey: (key, source = "api") => grid.controller.scrollToKey(key, source),
    }),
    [state.controller, edit, grid.controller],
  );
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  const outlined = editing && (!jiggle || reducedMotion);
  const { style } = usePartStyles(
    tokens,
    "default",
    "md",
    { disabled, dragging: session !== undefined, active: false, editing, outlined },
    reorderableListStyles,
    styles, "reorderableGrid",
  );
  const { style: gridStyle } = usePartStyles(tokens, "default", "md", { columns: grid.columns }, gridStyles, undefined, "grid");

  const byKey = useMemo(() => new Map(control.items.map((item) => [item.key, item])), [control.items]);
  const renderCell = useMemo(
    () => (key: string, index: number) => {
      const item = byKey.get(key);
      if (!item) return null;
      return (
        <ItemContext.Provider value={{ item, index, preview: false }}>
          {renderItem(item, { index, preview: false, editing })}
        </ItemContext.Provider>
      );
    },
    [byKey, renderItem, editing],
  );
  const renderPreview = (key: string) => {
    const item = byKey.get(key);
    if (!item) return null;
    const index = order.indexOf(key);
    return (
      <ItemContext.Provider value={{ item, index, preview: true }}>
        {renderItem(item, { index, preview: true, editing })}
      </ItemContext.Provider>
    );
  };
  const { releaseAnchor } = grid;
  const onLift = useMemo(
    () => () => {
      // A kept scroll anchor would pull the grid back while the drag scrolls it near an edge.
      releaseAnchor();
      if (!edit.get()) edit.set(true, "user", "longPress");
    },
    [edit, releaseAnchor],
  );

  const root = style("root");
  return (
    <ReorderSurface
      model={model}
      axis="grid"
      tokens={tokens}
      style={style}
      reducedMotion={reducedMotion}
      renderPreview={renderPreview}
      indicator={<DropIndicator />}
      onLift={onLift}
      onScroll={grid.onScroll}
      bridgeRef={bridge}
      layout={{ ...root.layout, ...layout }}
    >
      {(surface, overlay) => (
        <InstanceProvider
          tokens={tokens}
          style={style}
          styles={styles}
          model={model}
          surface={surface}
          disabled={disabled}
          reducedMotion={reducedMotion}
          itemPressDuration={editing ? reorderableGridMetrics.pressWhileEditing : reorderableGridMetrics.pressToLift}
          editing={editing}
          jiggle={jiggle}
          family="reorderableGrid"
          accessibilityActions={accessibilityActions}
        >
          {grid.ready ? (
            <GridRows
              rows={grid.rows}
              anchor={grid.anchor}
              animated={!reducedMotion}
              header={header}
              footer={footer}
              contentPadding={contentPadding}
              refreshControl={refreshControl}
              style={root.style}
              columns={grid.columns}
              spacing={spacing}
              itemHeight={itemHeight}
              rowStyle={gridStyle("row")}
              itemStyle={gridStyle("item")}
              renderCell={renderCell}
              registerRow={grid.registerRow}
            />
          ) : null}
          {overlay}
        </InstanceProvider>
      )}
    </ReorderSurface>
  );
}

export { Root };
