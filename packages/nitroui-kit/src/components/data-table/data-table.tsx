import {
  createContext,
  memo,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createListDataSource,
  List,
  ScrollViewContent,
  Text,
  View,
  ViewControllerContext,
  type ColorValue,
  type ListItem,
  type ListRenderers,
  type RefreshControl,
  type SharedViewProps,
  type ViewRef,
} from "nitro-ui-renderer";
import { ActionSheet } from "../action-sheet";
import { Button } from "../button";
import { Checkbox } from "../checkbox";
import { EmptyState } from "../empty-state";
import { IconButton } from "../icon-button";
import { Progress } from "../progress";
import { Skeleton } from "../skeleton";
import { Icon } from "../../native/icon";
import { horizontalScrollContent } from "../../native/layout/horizontal-scroll";
import { HorizontalScrollView } from "../../native/layout/horizontal-scroll-view";
import { ScrollEdgesHost, StickyOffsetHost, type NativeScrollEdges } from "../../native/scroll/hosts";
import { Semantics } from "../../native/semantics";
import type { AccessibilityAction } from "../../native/semantics/NativeSemanticsView.nitro";
import type { ActionSource, ChangeStatus } from "../../core";
import { createStyleResolver, usePartStyles, type PartStyleResolver } from "../../parts";
import { useTheme, type Theme } from "../../theme";
import {
  columnAlign,
  dataTableMetrics,
  dataTableCardHeight,
  dataTableRowHeight,
  formatCell,
  resolveColumnWidths,
  resolvePresentation,
  spokenRow,
  type DataTableColumn,
  type DataTableDensity,
  type DataTablePresentation,
  type DataTableRowAction,
  type DataTableSortDirection,
  type DataTableState,
  type DataTableStatus,
} from "./primitive";
import { dataTableStyles, type DataTablePart, type DataTableStyles, type DataTableVariant } from "./styles";
import { actionsFor, useDataTable, type DataTableControl } from "./use-data-table";

export type DataTableProps<Row> = DataTableControl<Row> &
  Pick<SharedViewProps, "layout"> & {
    variant?: DataTableVariant;
    density?: DataTableDensity;
    /** Keeps the first column (and the selection column) in place while the others scroll sideways. */
    stickyFirstColumn?: boolean;
    presentation?: DataTablePresentation;
    /** Width below which `presentation="auto"` shows cards. Defaults to 520 points. */
    cardBreakpoint?: number;
    status?: DataTableStatus;
    /** Shown in the error state as a retry button. */
    onRetry?(): void;
    /** Called when the person scrolls near the last row while `hasMore` is true. */
    onEndReached?(): void;
    hasMore?: boolean;
    /** Shows a spinner below the last row while the next rows load. */
    loadingMore?: boolean;
    refreshControl?: RefreshControl;
    styles?: DataTableStyles;
  };

type RowData<Row> = {
  row: Row;
  key: string;
  index: number;
  selected: boolean;
};
type Items<Row> = { row: RowData<Row>; card: RowData<Row>; footer: { loading: boolean } };

type TableScope = {
  style: PartStyleResolver<DataTablePart>;
  rowStyle(state: Partial<DataTableState>): PartStyleResolver<DataTablePart>;
  columns: readonly DataTableColumn<unknown>[];
  widths: readonly number[];
  aligns: readonly DataTableState["align"][];
  locale?: string;
  multiple: boolean;
  selectable: boolean;
  pressable: boolean;
  hasActions: boolean;
  sticky: boolean;
  stickyWidth: number;
  total: number;
  /** Rows before the current page, for the spoken position. */
  offset: number;
  density: DataTableDensity;
  disabled: boolean;
  labels: DataTableControl<unknown>["labels"];
  labelFor(row: unknown): string;
  actionsOf(row: unknown): readonly DataTableRowAction[];
  toggle(key: string, fromTouch: boolean, source?: ActionSource): void;
  press(key: string, fromTouch: boolean): void;
  rowAction(key: string, action: string): void;
  openActions(key: string): void;
};
const scrollContent = { ...horizontalScrollContent, alignItems: "stretch" } as const;

const TableContext = createContext<TableScope | undefined>(undefined);

function useScope(): TableScope {
  const scope = useContext(TableContext);
  if (!scope) throw new Error("DataTable rows must be inside DataTable.Root.");
  return scope;
}

/** Measures the view's width and height after layout and after every resize of the screen. */
function useMeasuredSize(view: React.RefObject<ViewRef | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const controller = useContext(ViewControllerContext);
  useLayoutEffect(() => {
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const measure = (attempts = 0) => {
      if (!active) return;
      const frame = view.current?.getFrame();
      if (frame && frame.width > 0 && frame.height > 0) {
        setSize((current) =>
          current.width === frame.width && current.height === frame.height
            ? current
            : { width: frame.width, height: frame.height },
        );
      } else if (attempts < 10) {
        retry = setTimeout(() => measure(attempts + 1), 16);
      }
    };
    measure();
    queueMicrotask(() => measure());
    const subscription = controller?.addOnSizeChangedListener(() => queueMicrotask(() => measure()));
    return () => {
      active = false;
      if (retry !== undefined) clearTimeout(retry);
      subscription?.remove();
    };
  }, [view, controller]);
  return size;
}

/** The sort chevron turns between directions with a native spring; reduced motion turns it at once. */
const SortIndicator = memo(function SortIndicator({
  direction,
  color,
  theme,
}: {
  direction: DataTableSortDirection | undefined;
  color: ColorValue;
  theme: Theme;
}) {
  const ref = useRef<ViewRef>(null);
  const shown = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    const view = ref.current;
    const angle = direction === "descending" ? 180 : 0;
    if (!view || shown.current === angle) return;
    const first = shown.current === undefined;
    shown.current = angle;
    if (first || theme.reducedMotion) {
      view.setRotation(angle);
      return;
    }
    const { duration, dampingRatio } = theme.tokens.motion.spring.snappy;
    view.animateSpring(duration, dampingRatio, () => view.setRotation(angle)).startAnimation();
  }, [direction, theme]);
  return (
    <View
      ref={ref}
      layout={{ width: 12, height: 12, alignItems: "center", justifyContent: "center" }}
      style={{ opacity: direction === undefined ? 0 : 1 }}
    >
      <Icon symbol="chevron.up" size={11} color={color} />
    </View>
  );
});

function HeaderCell({
  column,
  width,
  align,
  sticky,
  direction,
  onSort,
}: {
  column: DataTableColumn<unknown>;
  width: number;
  align: DataTableState["align"];
  sticky: boolean;
  direction: DataTableSortDirection | undefined;
  onSort(column: string): void;
}) {
  const theme = useTheme();
  const scope = useScope();
  const style = scope.rowStyle({ align, sticky, selected: direction !== undefined });
  const cell = style("headerCell");
  const text = style("headerText");
  const indicator = style("sortIndicator");
  const value =
    direction === "ascending"
      ? scope.labels.sortedAscending
      : direction === "descending"
        ? scope.labels.sortedDescending
        : undefined;
  const content = (
    <View layout={{ ...cell.layout, width, height: "100%" }} style={cell.style}>
      <Text {...text.text} layout={{ flexShrink: 1 }}>
        {column.header}
      </Text>
      {column.sortable ? (
        <SortIndicator direction={direction} color={indicator.text?.color ?? theme.tokens.colors.accent} theme={theme} />
      ) : null}
    </View>
  );
  if (!column.sortable) {
    return (
      <Semantics label={column.header} heading layout={{ width }}>
        {content}
      </Semantics>
    );
  }
  return (
    <Semantics
      label={column.header}
      role="button"
      heading
      value={value}
      hint={scope.labels.sortHint}
      disabled={scope.disabled}
      onActivate={() => onSort(column.key)}
      layout={{ width }}
    >
      {content}
    </Semantics>
  );
}

function Header({
  sortColumn,
  direction,
  allState,
  onSort,
  onSelectAll,
}: {
  sortColumn: string | undefined;
  direction: DataTableSortDirection | undefined;
  allState: boolean | "mixed";
  onSort(column: string): void;
  onSelectAll(on: boolean, source: ActionSource): ChangeStatus;
}) {
  const scope = useScope();
  const header = scope.style("header");
  const selection = scope.style("selection");
  const cells = scope.columns.map((column, index) => (
    <HeaderCell
      key={column.key}
      column={column}
      width={scope.widths[index] ?? 0}
      align={scope.aligns[index] ?? "start"}
      sticky={scope.sticky && index === 0}
      direction={sortColumn === column.key ? direction : undefined}
      onSort={onSort}
    />
  ));
  const checkbox = scope.multiple ? (
    <View
      layout={{ ...selection.layout, width: dataTableMetrics.selectionWidth }}
      style={scope.sticky ? { background: header.style?.background } : undefined}
    >
      <Checkbox.Root
        label={scope.labels.selectAll}
        mixedLabel={scope.labels.someSelected}
        variant="mixed"
        size="sm"
        value={allState}
        disabled={scope.disabled}
        onValueChange={(checked, details) => {
          if (checked === "mixed") {
            details.preventDefault();
            return;
          }
          const status = onSelectAll(checked, details.source);
          if (status !== "accepted" && status !== "requested") details.preventDefault();
        }}
      >
        <Checkbox.Control />
      </Checkbox.Root>
    </View>
  ) : null;
  const trailing = scope.hasActions ? <View layout={{ width: dataTableMetrics.actionsWidth }} /> : null;
  if (!scope.sticky) {
    return (
      <View layout={header.layout} style={header.style}>
        {checkbox}
        {cells}
        {trailing}
      </View>
    );
  }
  // The leading cells float above the others in a native host that cancels the sideways scroll.
  return (
    <View layout={header.layout} style={header.style}>
      <View layout={{ width: scope.stickyWidth }} />
      {cells.slice(1)}
      {trailing}
      <StickyOffsetHost
        layout={{ position: "absolute", left: 0, top: 0, bottom: 0, flexDirection: "row", width: scope.stickyWidth }}
        style={{ background: header.style?.background }}
      >
        {checkbox}
        {cells[0]}
      </StickyOffsetHost>
    </View>
  );
}

function CellText({ text, style }: { text: string; style: PartStyleResolver<DataTablePart> }) {
  const part = style("cellText");
  return (
    <Text {...part.text} layout={{ flexShrink: 1, ...part.layout }}>
      {text}
    </Text>
  );
}

const TableRow = memo(function TableRow({ data }: { data: RowData<unknown> }) {
  const scope = useScope();
  const { row, key, index, selected } = data;
  const odd = index % 2 === 1;
  const rowStyle = scope.rowStyle({ selected, odd });
  const shell = rowStyle("row");
  const name = scope.labelFor(row);
  const spoken = useMemo(() => spokenRow(scope.columns, row, scope.locale), [scope.columns, row, scope.locale]);
  const actions = scope.actionsOf(row);
  const accessibilityActions = useMemo<AccessibilityAction[]>(() => {
    const list: AccessibilityAction[] = [];
    if (scope.selectable && scope.pressable) {
      list.push({ name: scope.labels.selectRow(name), perform: () => scope.toggle(key, false) });
    }
    for (const entry of actions) list.push({ name: entry.label, perform: () => scope.rowAction(key, entry.key) });
    return list;
  }, [scope, name, key, actions]);
  const cells = scope.columns.map((column, columnIndex) => {
    const sticky = scope.sticky && columnIndex === 0;
    const style = scope.rowStyle({ selected, odd, sticky, align: scope.aligns[columnIndex] ?? "start" });
    const cell = style("cell");
    return (
      <View key={column.key} layout={{ ...cell.layout, width: scope.widths[columnIndex] ?? 0 }} style={cell.style}>
        <CellText text={formatCell(column, row, scope.locale)} style={style} />
      </View>
    );
  });
  const selection = scope.multiple ? (
    <View
      layout={{ ...rowStyle("selection").layout, width: dataTableMetrics.selectionWidth }}
      style={scope.sticky ? { background: rowStyle("cell").style?.background ?? shell.style?.background } : undefined}
    >
      <Checkbox.Root
        label={scope.labels.selectRow(name)}
        size="sm"
        value={selected}
        disabled={scope.disabled}
        agentId={key}
        onValueChange={(_, details) => {
          details.preventDefault();
          scope.toggle(key, false, details.source);
        }}
      >
        <Checkbox.Control />
      </Checkbox.Root>
    </View>
  ) : null;
  const trailing = scope.hasActions ? (
    <View layout={{ width: dataTableMetrics.actionsWidth, alignItems: "center", justifyContent: "center" }}>
      {actions.length > 0 ? (
        <IconButton.Root
          icon="ellipsis"
          label={scope.labels.rowActions(name)}
          variant="ghost"
          size="sm"
          disabled={scope.disabled}
          agentId={`${key}:actions`}
          onPress={() => scope.openActions(key)}
        />
      ) : null}
    </View>
  ) : null;
  const activates = scope.pressable || scope.selectable;
  return (
    <Semantics
      label={spoken}
      role={scope.pressable ? "button" : undefined}
      hint={scope.labels.rowPosition(scope.offset + index + 1, scope.total)}
      selected={selected}
      disabled={scope.disabled}
      actions={accessibilityActions}
      onActivateWithOrigin={
        activates
          ? (fromTouch) => (scope.pressable ? scope.press(key, fromTouch) : scope.toggle(key, fromTouch))
          : undefined
      }
      layout={{ flex: 1 }}
    >
      {scope.sticky ? (
        <View layout={shell.layout} style={shell.style}>
          <View layout={{ width: scope.stickyWidth }} />
          {cells.slice(1)}
          {trailing}
          <StickyOffsetHost
            layout={{ position: "absolute", left: 0, top: 0, bottom: 0, flexDirection: "row", width: scope.stickyWidth }}
          >
            {selection}
            {cells[0]}
          </StickyOffsetHost>
        </View>
      ) : (
        <View layout={shell.layout} style={shell.style}>
          {selection}
          {cells}
          {trailing}
        </View>
      )}
    </Semantics>
  );
});

const CardRow = memo(function CardRow({ data }: { data: RowData<unknown> }) {
  const scope = useScope();
  const { row, key, index, selected } = data;
  const style = scope.rowStyle({ selected, odd: index % 2 === 1 });
  const card = style("card");
  const [first, ...rest] = scope.columns;
  const name = scope.labelFor(row);
  const actions = scope.actionsOf(row);
  const accessibilityActions = useMemo<AccessibilityAction[]>(() => {
    const list: AccessibilityAction[] = [];
    if (scope.selectable && scope.pressable) {
      list.push({ name: scope.labels.selectRow(name), perform: () => scope.toggle(key, false) });
    }
    for (const entry of actions) list.push({ name: entry.label, perform: () => scope.rowAction(key, entry.key) });
    return list;
  }, [scope, name, key, actions]);
  const activates = scope.pressable || scope.selectable;
  return (
    <Semantics
      label={spokenRow(scope.columns, row, scope.locale)}
      role={scope.pressable ? "button" : undefined}
      hint={scope.labels.rowPosition(scope.offset + index + 1, scope.total)}
      selected={selected}
      disabled={scope.disabled}
      actions={accessibilityActions}
      onActivateWithOrigin={
        activates
          ? (fromTouch) => (scope.pressable ? scope.press(key, fromTouch) : scope.toggle(key, fromTouch))
          : undefined
      }
      layout={{ flex: 1 }}
    >
      <View layout={card.layout} style={card.style}>
        <View layout={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {scope.multiple ? (
            <Checkbox.Root
              label={scope.labels.selectRow(name)}
              size="sm"
              value={selected}
              disabled={scope.disabled}
              agentId={key}
              onValueChange={(_, details) => {
                details.preventDefault();
                scope.toggle(key, false, details.source);
              }}
            >
              <Checkbox.Control />
            </Checkbox.Root>
          ) : null}
          <Text {...style("cardTitle").text} layout={{ flex: 1 }}>
            {first ? formatCell(first, row, scope.locale) : ""}
          </Text>
          {actions.length > 0 ? (
            <IconButton.Root
              icon="ellipsis"
              label={scope.labels.rowActions(name)}
              variant="ghost"
              size="sm"
              disabled={scope.disabled}
              agentId={`${key}:actions`}
              onPress={() => scope.openActions(key)}
            />
          ) : null}
        </View>
        {rest.map((column) => {
          const field = style("cardField");
          return (
            <View key={column.key} layout={field.layout} style={field.style}>
              <Text {...style("cardLabel").text}>{column.header}</Text>
              <Text {...style("cardValue").text} layout={style("cardValue").layout}>
                {formatCell(column, row, scope.locale)}
              </Text>
            </View>
          );
        })}
      </View>
    </Semantics>
  );
});

function Footer({ loading }: { loading: boolean }) {
  const scope = useScope();
  const footer = scope.style("footer");
  return (
    <View layout={footer.layout} style={footer.style}>
      {loading ? <Progress.Root label={scope.labels.loading} variant="spinner" size="sm" /> : null}
    </View>
  );
}

const renderers: ListRenderers<Items<unknown>> = {
  row: ({ item }) => <TableRow data={item.data} />,
  card: ({ item }) => <CardRow data={item.data} />,
  footer: ({ item }) => <Footer loading={item.data.loading} />,
};

function Pagination({
  page,
  pages,
  onPrevious,
  onNext,
}: {
  page: number;
  pages: number;
  onPrevious(): void;
  onNext(): void;
}) {
  const { tokens } = useTheme();
  const scope = useScope();
  const bar = scope.style("pagination");
  return (
    <View layout={bar.layout} style={bar.style}>
      <IconButton.Root
        icon="chevron.backward"
        label={scope.labels.previousPage}
        variant="ghost"
        disabled={scope.disabled || page <= 1}
        onPress={onPrevious}
      />
      <Semantics label={scope.labels.page(page, pages)} role="text">
        <Text fontSize={tokens.text.footnote.fontSize} lineHeight={tokens.text.footnote.lineHeight} color={tokens.colors.muted}>
          {scope.labels.page(page, pages)}
        </Text>
      </Semantics>
      <IconButton.Root
        icon="chevron.forward"
        label={scope.labels.nextPage}
        variant="ghost"
        disabled={scope.disabled || page >= pages}
        onPress={onNext}
      />
    </View>
  );
}

/**
 * A recycled native table for mobile: a sticky header, an optional sticky first column, sideways
 * scrolling, sorting that moves rows instead of redrawing them, single or multiple selection,
 * paging or infinite loading, and cards on narrow screens.
 */
function Root<Row>({
  variant = "plain",
  density = "standard",
  stickyFirstColumn = false,
  presentation = "auto",
  cardBreakpoint = dataTableMetrics.cardBreakpoint,
  status = "ready",
  onRetry,
  onEndReached,
  hasMore = false,
  loadingMore = false,
  refreshControl,
  styles,
  layout,
  ...control
}: DataTableProps<Row>) {
  const theme = useTheme();
  const { tokens, reducedMotion } = theme;
  const [anchor, setAnchor] = useState<{ type: "row" | "card"; key: string; alignment: number }>();
  const anchorRequests = useRef(0);
  const cardsRef = useRef(false);
  const scrollTo = useCallback((key: string) => {
    anchorRequests.current += 1;
    // The list keeps an anchor until the person drags; a new alignment asks for it again.
    setAnchor({ type: cardsRef.current ? "card" : "row", key, alignment: 0.5 + (anchorRequests.current % 2) * 1e-6 });
  }, []);
  const table = useDataTable(control, scrollTo);
  const { model } = table;
  const disabled = control.disabled ?? false;
  const selectionMode = control.selectionMode ?? "none";

  const viewport = useRef<ViewRef>(null);
  const size = useMeasuredSize(viewport);
  const mode = resolvePresentation(presentation, size.width, cardBreakpoint);
  const cards = mode === "cards";
  cardsRef.current = cards;

  const { style, context } = usePartStyles(
    tokens,
    variant,
    density,
    { density, selected: false, cards, sticky: false, align: "start" as const, odd: false, disabled },
    dataTableStyles,
    styles,
    "dataTable",
  );
  const rowStyle = useMemo(() => {
    const cache = new Map<string, PartStyleResolver<DataTablePart>>();
    return (state: Partial<DataTableState>) => {
      const id = `${state.selected ? 1 : 0}${state.odd ? 1 : 0}${state.sticky ? 1 : 0}${state.align ?? "start"}`;
      let resolver = cache.get(id);
      if (!resolver) {
        const scoped = { ...context, state: { ...context.state, ...state } };
        resolver = createStyleResolver<DataTablePart, DataTableVariant, DataTableDensity, DataTableState>(
          scoped,
          dataTableStyles,
          styles,
          "dataTable",
        );
        cache.set(id, resolver);
      }
      return resolver;
    };
  }, [context, styles]);

  const columns = control.columns as readonly DataTableColumn<unknown>[];
  const multiple = selectionMode === "multiple";
  const rowsHaveActions = control.rowActions !== undefined;
  const reserved = (multiple ? dataTableMetrics.selectionWidth : 0) + (rowsHaveActions ? dataTableMetrics.actionsWidth : 0);
  const { widths, total: tableWidth } = useMemo(
    () => resolveColumnWidths(columns, size.width, reserved),
    [columns, size.width, reserved],
  );
  const sample = control.rows[0] as unknown;
  const aligns = useMemo(() => columns.map((column) => columnAlign(column, sample)), [columns, sample]);
  const sticky = stickyFirstColumn && !cards && columns.length > 1;
  const stickyWidth = (multiple ? dataTableMetrics.selectionWidth : 0) + (widths[0] ?? 0);

  const rowHeight = dataTableRowHeight(density, tokens.text[density === "compact" ? "subheadline" : "body"].lineHeight);
  const cardHeight =
    dataTableCardHeight(
      Math.max(0, columns.length - 1),
      Math.max(tokens.text.headline.lineHeight, multiple || rowsHaveActions ? 44 : 0),
      tokens.text.subheadline.lineHeight,
      tokens.spacing.lg,
      tokens.spacing.xs,
    ) +
    tokens.spacing.xs * 2;

  const [actionKey, setActionKey] = useState<string>();
  const latest = useRef({ control, model });
  useLayoutEffect(() => {
    latest.current = { control, model };
  });
  const scope = useMemo<TableScope>(
    () => ({
      style,
      rowStyle,
      columns,
      widths,
      aligns,
      locale: control.locale,
      multiple,
      selectable: selectionMode !== "none",
      pressable: control.onRowPress !== undefined,
      hasActions: rowsHaveActions,
      sticky,
      stickyWidth,
      total: control.totalRows ?? control.rows.length,
      offset: control.pageSize ? (table.page - 1) * control.pageSize : 0,
      density,
      disabled,
      labels: control.labels,
      labelFor: (row) => latest.current.model.labelFor(row as Row),
      actionsOf: (row) => actionsFor(latest.current.control, row as Row),
      toggle: (key, fromTouch, source = "user") => {
        latest.current.model.actions.toggleRow(key, source, fromTouch);
      },
      press: (key) => {
        latest.current.model.actions.pressRow(key, "user");
      },
      rowAction: (key, name) => {
        latest.current.model.actions.rowAction(key, name, "user");
      },
      openActions: (key) => setActionKey(key),
    }),
    [
      style,
      rowStyle,
      columns,
      widths,
      aligns,
      control.locale,
      multiple,
      selectionMode,
      control.onRowPress,
      rowsHaveActions,
      sticky,
      stickyWidth,
      control.totalRows,
      control.rows.length,
      control.pageSize,
      table.page,
      density,
      disabled,
      control.labels,
    ],
  );

  // The rows the list shows. Identity follows the record key, so a sort moves rows natively.
  const [source] = useState(() =>
    createListDataSource<Items<unknown>>({
      isContentEqualByType: {
        row: (a, b) => a.data.row === b.data.row && a.data.selected === b.data.selected && a.data.index === b.data.index,
        card: (a, b) => a.data.row === b.data.row && a.data.selected === b.data.selected && a.data.index === b.data.index,
        footer: (a, b) => a.data.loading === b.data.loading,
      },
    }),
  );
  const mounted = useRef(false);
  const shownOrder = useRef<readonly string[]>([]);
  useLayoutEffect(() => {
    const type = cards ? "card" : "row";
    const height = cards ? cardHeight : rowHeight;
    const items: ListItem<Items<unknown>>[] = table.visible.map((row, index) => {
      const key = table.visibleKeys[index] ?? String(index);
      return {
        key,
        type,
        height,
        data: { row, key, index, selected: table.selectedSet.has(key) },
      };
    });
    if (loadingMore) items.push({ key: "footer", type: "footer", data: { loading: true }, height: 56 });
    // Sorting moves rows to their new places; a large table reorders without animation.
    const reordered =
      mounted.current &&
      shownOrder.current.length === table.visibleKeys.length &&
      shownOrder.current.some((key, index) => key !== table.visibleKeys[index]);
    const animate = reordered && !reducedMotion && items.length <= dataTableMetrics.animatedSortLimit;
    source.replaceData(items, animate);
    shownOrder.current = table.visibleKeys;
    mounted.current = true;
  }, [source, table.visible, table.visibleKeys, table.selectedSet, cards, cardHeight, rowHeight, loadingMore, reducedMotion]);

  // Columns, widths and labels live in context; a change re-renders the bound cells only.
  const edges = useRef<NativeScrollEdges>(null);
  const endState = useRef({ hasMore, loadingMore, onEndReached });
  useLayoutEffect(() => {
    endState.current = { hasMore, loadingMore, onEndReached };
  });
  const onEdgesChange = useCallback((_: boolean, nearEnd: boolean) => {
    const { hasMore: more, loadingMore: busy, onEndReached: load } = endState.current;
    if (nearEnd && more && !busy) load?.();
  }, []);

  const actionRow = actionKey === undefined ? undefined : model.rowFor(actionKey);
  const sheetActions = useMemo(() => {
    if (actionRow === undefined || actionKey === undefined) return [];
    return [
      ...actionsFor(control, actionRow).map((entry) => ({
        id: entry.key,
        label: entry.label,
        role: entry.destructive ? ("destructive" as const) : ("default" as const),
        onPress: () => {
          model.actions.rowAction(actionKey, entry.key, "user");
        },
      })),
      { id: "__cancel", label: control.labels.cancel, role: "cancel" as const, onPress: () => {} },
    ];
  }, [actionRow, actionKey, control, model]);

  const root = style("root");
  const statusStyle = style("status");
  const empty = status === "ready" && table.visible.length === 0;
  let body: ReactNode;
  if (status === "loading" && table.visible.length === 0) {
    body = (
      <View layout={statusStyle.layout} style={statusStyle.style}>
        <Skeleton.Root label={control.labels.loading} variant="row" count={6} />
      </View>
    );
  } else if (status === "error") {
    body = (
      <View layout={statusStyle.layout} style={statusStyle.style}>
        <EmptyState.Root
          title={control.labels.errorTitle}
          description={control.labels.errorDescription}
          symbol="exclamationmark.triangle"
          primary={
            onRetry ? <Button.Root label={control.labels.retry} variant="secondary" onPress={onRetry} /> : undefined
          }
        />
      </View>
    );
  } else if (empty) {
    body = (
      <View layout={statusStyle.layout} style={statusStyle.style}>
        <EmptyState.Root title={control.labels.emptyTitle} description={control.labels.emptyDescription} symbol="tablecells" />
      </View>
    );
  } else {
    const anchorItem = anchor && anchor.type === (cards ? "card" : "row") && table.visibleKeys.includes(anchor.key)
      ? anchor
      : undefined;
    body = (
      <ScrollEdgesHost
        ref={edges}
        layout={{ flex: 1 }}
        endThreshold={dataTableMetrics.endThreshold}
        onEdgesChange={onEndReached ? onEdgesChange : undefined}
      >
        <List
          dataSource={source}
          renderers={renderers}
          estimatedItemSize={cards ? cardHeight : rowHeight}
          anchorItem={anchorItem}
          refreshControl={refreshControl}
          contentPadding={cards ? { top: tokens.spacing.xs, bottom: tokens.spacing.lg } : undefined}
          layout={{ flex: 1 }}
        />
      </ScrollEdgesHost>
    );
  }

  const headerProps = {
    sortColumn: table.sort?.column,
    direction: table.sort?.direction,
    allState: table.allState,
    onSort: (column: string) => {
      model.actions.sort(column, undefined, "user");
    },
    onSelectAll: model.selectAll,
  };

  return (
    <TableContext.Provider value={scope}>
      <Semantics label={control.label} role="group" layout={{ ...root.layout, ...layout }} style={root.style}>
        <View ref={viewport} layout={{ flex: 1 }}>
          {size.width === 0 ? null : cards ? (
            body
          ) : (
            <HorizontalScrollView showsIndicator={tableWidth > size.width} layout={{ flex: 1 }}>
              <ScrollViewContent layout={scrollContent}>
                <View layout={{ width: tableWidth, height: size.height, flexShrink: 0 }}>
                  <Header {...headerProps} />
                  {body}
                </View>
              </ScrollViewContent>
            </HorizontalScrollView>
          )}
        </View>
        {control.pageSize ? (
          <Pagination
            page={table.page}
            pages={table.pages}
            onPrevious={() => model.actions.previousPage("user")}
            onNext={() => model.actions.nextPage("user")}
          />
        ) : null}
        {control.rowActions ? (
          <ActionSheet.Root
            label={actionRow === undefined ? control.label : control.labels.rowActions(model.labelFor(actionRow))}
            title={actionRow === undefined ? control.label : model.labelFor(actionRow)}
            actions={sheetActions}
            open={actionKey !== undefined}
            onOpenChange={(open) => {
              if (!open) setActionKey(undefined);
            }}
          >
            <ActionSheet.Content />
          </ActionSheet.Root>
        ) : null}
      </Semantics>
    </TableContext.Provider>
  );
}

export { Root };
