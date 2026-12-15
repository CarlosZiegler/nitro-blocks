import { createContext, useContext, useMemo, useRef, type ReactNode } from "react";
import { View, type EdgeInsets, type RefreshControl, type SharedViewProps } from "nitro-ui-renderer";
import type { NativeScrollBridge } from "../../native/reorder/scroll-bridge-host";
import { ScrollBridgeHost } from "../../native/reorder/scroll-bridge-host";
import { Semantics } from "../../native/semantics";
import { usePartStyles, type PartProps } from "../../parts";
import { useTheme } from "../../theme";
import type { GridItem } from "./primitive";
import { GridRows } from "./rows";
import { gridStyles, type GridPart, type GridStyles } from "./styles";
import { useGridControl, type GridControl } from "./use-grid";

export type GridItemInfo = { index: number };

export type GridProps<Item extends GridItem> = Omit<GridControl, "spacing" | "inset" | "discoverable"> &
  Pick<SharedViewProps, "layout"> & {
    items: readonly Item[];
    /** Content of one cell, usually a `Grid.Item`. Called for recycled rows. */
    renderItem(item: Item, info: GridItemInfo): ReactNode;
    /** Height of every item in points. Rows are fixed height, so the grid can recycle them. */
    itemHeight: number;
    /** Points between items. Defaults to the theme's `md` spacing. */
    spacing?: number;
    /** Non-scrolling content above the first row, e.g. a title. */
    header?: ReactNode;
    footer?: ReactNode;
    contentPadding?: Partial<EdgeInsets>;
    /** Native pull-to-refresh, passed to the underlying `List`. */
    refreshControl?: RefreshControl;
    styles?: GridStyles;
  };

type GridScope = { style: GridStyles | undefined };
const GridContext = createContext<GridScope | undefined>(undefined);

/**
 * A recycled grid of fixed-height items over the renderer's native `List`: columns from a count
 * or a minimum width, `scrollToKey`, and the visible range as the person scrolls or the size changes.
 */
function Root<Item extends GridItem>({
  items,
  renderItem,
  itemHeight,
  spacing: spacingProp,
  header,
  footer,
  contentPadding,
  refreshControl,
  styles,
  layout,
  ...control
}: GridProps<Item>) {
  const { tokens, reducedMotion } = useTheme();
  const spacing = spacingProp ?? tokens.spacing.md;
  const bridge = useRef<NativeScrollBridge>(null);
  const keys = useMemo(() => items.map((item) => item.key), [items]);
  const byKey = useMemo(() => new Map(items.map((item) => [item.key, item])), [items]);
  const inset = (contentPadding?.left ?? 0) + (contentPadding?.right ?? 0);
  const grid = useGridControl(keys, { ...control, spacing, inset }, bridge);
  const { style } = usePartStyles(tokens, "default", "md", { columns: grid.columns }, gridStyles, styles, "grid");
  const renderCell = useMemo(
    () => (key: string, index: number) => {
      const item = byKey.get(key);
      return item ? renderItem(item, { index }) : null;
    },
    [byKey, renderItem],
  );
  const scope = useMemo(() => ({ style: styles }), [styles]);
  const root = style("root");
  return (
    <GridContext.Provider value={scope}>
      <ScrollBridgeHost ref={bridge} layout={{ ...root.layout, ...layout }} onScroll={grid.onScroll}>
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
            rowStyle={style("row")}
            itemStyle={style("item")}
            renderCell={renderCell}
            registerRow={grid.registerRow}
          />
        ) : null}
      </ScrollBridgeHost>
    </GridContext.Provider>
  );
}

export type GridItemProps = PartProps<GridPart> &
  Pick<SharedViewProps, "layout" | "style"> & {
    /** The spoken name of a tappable item. Without it the content speaks for itself. */
    label?: string;
    hint?: string;
    onPress?: () => void;
    children?: ReactNode;
  };

/** The content of one cell. With `label` and `onPress` it is one button for VoiceOver and TalkBack. */
function Item({ label, hint, onPress, layout, style, children }: GridItemProps) {
  if (!useContext(GridContext)) throw new Error("Grid.Item must be rendered by Grid.Root.");
  const merged = { flex: 1, ...layout };
  if (label === undefined && onPress === undefined) {
    return (
      <View layout={merged} style={style}>
        {children}
      </View>
    );
  }
  return (
    <Semantics label={label} hint={hint} role={onPress ? "button" : undefined} onActivate={onPress} layout={merged} style={style}>
      {children}
    </Semantics>
  );
}

export { Item, Root };
