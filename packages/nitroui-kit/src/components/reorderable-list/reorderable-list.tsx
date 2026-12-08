import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  createListDataSource,
  List,
  type EdgeInsets,
  type ListItem,
  type ListRenderers,
  type RefreshControl,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { usePartStyles } from "../../parts";
import { useTheme } from "../../theme";
import { ItemContext, parts, type ReorderableInstance } from "./context";
import { DropIndicator } from "./parts";
import type { ReorderableItem } from "./primitive";
import { reorderableListMetrics, reorderableListStyles, type ReorderableListStyles } from "./styles";
import { ReorderSurface } from "./surface";
import { useReorderControl, type ReorderControl } from "./use-reorderable-list";

export type ReorderableItemInfo = {
  /** Position in the current order. */
  index: number;
  /** True for the copy that floats under the finger during a drag. */
  preview: boolean;
};

export type ReorderableListProps<Item extends ReorderableItem> = ReorderControl<Item> &
  Pick<SharedViewProps, "layout"> & {
    /** Returns a `ReorderableList.Item` for the record. Called for recycled cells and for the drag preview. */
    renderItem(item: Item, info: ReorderableItemInfo): ReactNode;
    /** `handle` (default): only a `Handle` starts a drag. `item`: a finger resting on the item also does. */
    dragActivation?: "handle" | "item";
    /** Non-reorderable content above the items, e.g. a section title. */
    header?: ReactNode;
    /** Non-reorderable content below the items, e.g. an explanation. */
    footer?: ReactNode;
    contentPadding?: Partial<EdgeInsets>;
    /**
     * Height of every item in points. Required: items are laid out at a fixed height, which keeps
     * drop targets steady; self-sized items came out taller than their content in testing.
     */
    itemHeight: number;
    /** Native pull-to-refresh, passed to the underlying `List`. */
    refreshControl?: RefreshControl;
    styles?: ReorderableListStyles;
  };

type Rows<Item> = { header: ReactNode; item: Item; footer: ReactNode };

type RenderScope = {
  render(item: ReorderableItem, info: ReorderableItemInfo): ReactNode;
  order: readonly string[];
};
const RenderContext = createContext<RenderScope | undefined>(undefined);

function ItemCell({ item }: { item: ReorderableItem }) {
  const scope = useContext(RenderContext);
  const index = scope?.order.indexOf(item.key) ?? -1;
  const value = useMemo(() => ({ item, index, preview: false }), [item, index]);
  if (!scope) return null;
  return <ItemContext.Provider value={value}>{scope.render(item, { index, preview: false })}</ItemContext.Provider>;
}

function SlotCell({ node }: { node: ReactNode }) {
  return <>{node}</>;
}

const renderers: ListRenderers<Rows<ReorderableItem>> = {
  header: ({ item }) => <SlotCell node={item.data} />,
  item: ({ item }) => <ItemCell item={item.data} />,
  footer: ({ item }) => <SlotCell node={item.data} />,
};

/**
 * A recycled native list whose items a person reorders by dragging a handle (or the item), with
 * VoiceOver and TalkBack actions, a controller and agent actions. Order is keyed by record ids.
 */
function Root<Item extends ReorderableItem>({
  renderItem,
  dragActivation = "handle",
  header,
  footer,
  contentPadding,
  itemHeight,
  refreshControl,
  styles,
  layout,
  ...control
}: ReorderableListProps<Item>) {
  const theme = useTheme();
  const { tokens, reducedMotion } = theme;
  const state = useReorderControl(control, { component: "ReorderableList", role: "list" });
  const { model, order, session, accessibilityActions } = state;
  const disabled = control.disabled ?? false;
  const { style } = usePartStyles(
    tokens,
    "default",
    "md",
    { disabled, dragging: session !== undefined, active: false, editing: false, outlined: false },
    reorderableListStyles,
    styles, "reorderableList",
  );
  const [source] = useState(() =>
    createListDataSource<Rows<ReorderableItem>>({
      isContentEqualByType: { item: (previous, next) => previous.data === next.data },
    }),
  );
  const byKey = useMemo(() => new Map(control.items.map((item) => [item.key, item])), [control.items]);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    const rows: ListItem<Rows<ReorderableItem>>[] = [];
    if (header !== undefined) rows.push({ key: "header", type: "header", data: header });
    for (const key of order) {
      const item = byKey.get(key);
      if (item) rows.push({ key, type: "item", data: item, height: itemHeight });
    }
    if (footer !== undefined) rows.push({ key: "footer", type: "footer", data: footer });
    // Moves keep each row's identity, so the list animates them instead of rebinding cells.
    source.replaceData(rows, mounted.current && !reducedMotion);
    mounted.current = true;
  }, [source, order, byKey, header, footer, reducedMotion, itemHeight]);

  const render = useMemo(
    () => (item: ReorderableItem, info: ReorderableItemInfo) => renderItem(item as Item, info),
    [renderItem],
  );
  const scope = useMemo(() => ({ render, order }), [render, order]);
  const renderPreview = (key: string) => {
    const item = byKey.get(key);
    if (!item) return null;
    const info = { index: order.indexOf(key), preview: true };
    return <ItemContext.Provider value={{ item, ...info }}>{render(item, info)}</ItemContext.Provider>;
  };

  const root = style("root");
  const itemPressDuration = dragActivation === "item" ? reorderableListMetrics.longPress : -1;
  return (
    <ReorderSurface
      model={model}
      axis="vertical"
      tokens={tokens}
      style={style}
      reducedMotion={reducedMotion}
      renderPreview={renderPreview}
      indicator={<DropIndicator />}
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
          itemPressDuration={itemPressDuration}
          editing={false}
          jiggle={false}
          family="reorderableList"
          accessibilityActions={accessibilityActions}
        >
          <RenderContext.Provider value={scope}>
            <List
              dataSource={source}
              renderers={renderers}
              contentPadding={contentPadding}
              estimatedItemSize={itemHeight}
              refreshControl={refreshControl}
              layout={{ flex: 1 }}
              style={root.style}
            />
          </RenderContext.Provider>
          {overlay}
        </InstanceProvider>
      )}
    </ReorderSurface>
  );
}

/** Shares one memoized instance with every part, the drag preview included. */
export function InstanceProvider({
  tokens,
  style,
  styles,
  model,
  surface,
  disabled,
  reducedMotion,
  itemPressDuration,
  editing,
  jiggle,
  accessibilityActions,
  family,
  children,
}: ReorderableInstance & { children: ReactNode }) {
  const value = useMemo<ReorderableInstance>(
    () => ({ family, tokens, style, styles, model, surface, disabled, reducedMotion, itemPressDuration, editing, jiggle, accessibilityActions }),
    [family, tokens, style, styles, model, surface, disabled, reducedMotion, itemPressDuration, editing, jiggle, accessibilityActions],
  );
  return <parts.Provider instance={value}>{children}</parts.Provider>;
}

export { Root };
