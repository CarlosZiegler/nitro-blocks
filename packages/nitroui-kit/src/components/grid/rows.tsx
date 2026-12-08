import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  createListDataSource,
  List,
  View,
  type EdgeInsets,
  type ListItem,
  type ListRenderers,
  type RefreshControl,
  type ViewRef,
} from "nitro-ui-renderer";
import type { NativePartStyle } from "../../parts";
import { gridRowKey } from "./primitive";

type RowData = { index: number; keys: readonly string[] };
type Rows = { header: ReactNode; row: RowData; footer: ReactNode };

type RowScope = {
  columns: number;
  spacing: number;
  itemHeight: number;
  rowStyle: NativePartStyle;
  itemStyle: NativePartStyle;
  renderCell(key: string, index: number): ReactNode;
  registerRow(index: number, view: ViewRef): () => void;
};
const RowContext = createContext<RowScope | undefined>(undefined);

function GridRow({ row }: { row: RowData }) {
  const scope = useContext(RowContext);
  const ref = useRef<ViewRef>(null);
  const register = scope?.registerRow;
  useLayoutEffect(() => {
    const view = ref.current;
    if (!view || !register) return;
    return register(row.index, view);
  }, [register, row.index]);
  if (!scope) return null;
  const { columns, spacing, itemHeight, rowStyle, itemStyle, renderCell } = scope;
  const cells: ReactNode[] = row.keys.map((key, column) => (
    <View key={key} layout={{ ...itemStyle.layout, height: itemHeight }} style={itemStyle.style}>
      {renderCell(key, row.index * columns + column)}
    </View>
  ));
  // The last row keeps the column widths of the full rows.
  for (let missing = row.keys.length; missing < columns; missing++) {
    cells.push(<View key={`empty:${missing}`} layout={{ ...itemStyle.layout, height: itemHeight }} />);
  }
  return (
    <View ref={ref} layout={{ ...rowStyle.layout, gap: spacing, paddingBottom: spacing }} style={rowStyle.style}>
      {cells}
    </View>
  );
}

function Slot({ node }: { node: ReactNode }) {
  return <>{node}</>;
}

const renderers: ListRenderers<Rows> = {
  header: ({ item }) => <Slot node={item.data} />,
  row: ({ item }) => <GridRow row={item.data} />,
  footer: ({ item }) => <Slot node={item.data} />,
};

const sameKeys = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((key, index) => key === b[index]);

export type GridRowsProps = Omit<RowScope, "rowStyle" | "itemStyle"> & {
  rows: readonly (readonly string[])[];
  rowStyle: NativePartStyle;
  itemStyle: NativePartStyle;
  anchor: { key: string; alignment: number } | undefined;
  animated: boolean;
  header?: ReactNode;
  footer?: ReactNode;
  contentPadding?: Partial<EdgeInsets>;
  refreshControl?: RefreshControl;
  style?: NativePartStyle["style"];
};

/** The rows of a grid as recycled `List` items of a fixed height. */
export function GridRows({
  rows,
  anchor,
  animated,
  header,
  footer,
  contentPadding,
  refreshControl,
  style,
  columns,
  spacing,
  itemHeight,
  rowStyle,
  itemStyle,
  renderCell,
  registerRow,
}: GridRowsProps) {
  const [source] = useState(() =>
    createListDataSource<Rows>({
      isContentEqualByType: { row: (previous, next) => sameKeys(previous.data.keys, next.data.keys) },
    }),
  );
  const mounted = useRef(false);
  useLayoutEffect(() => {
    const items: ListItem<Rows>[] = [];
    if (header !== undefined) items.push({ key: "header", type: "header", data: header });
    for (const [index, keys] of rows.entries()) {
      items.push({ key: gridRowKey(index), type: "row", data: { index, keys }, height: itemHeight + spacing });
    }
    if (footer !== undefined) items.push({ key: "footer", type: "footer", data: footer });
    source.replaceData(items, mounted.current && animated);
    mounted.current = true;
  }, [source, rows, header, footer, itemHeight, spacing, animated]);
  const scope = useMemo(
    () => ({ columns, spacing, itemHeight, rowStyle, itemStyle, renderCell, registerRow }),
    [columns, spacing, itemHeight, rowStyle, itemStyle, renderCell, registerRow],
  );
  return (
    <RowContext.Provider value={scope}>
      <List
        dataSource={source}
        renderers={renderers}
        anchorItem={anchor ? { type: "row", key: anchor.key, alignment: anchor.alignment } : undefined}
        contentPadding={contentPadding}
        refreshControl={refreshControl}
        estimatedItemSize={itemHeight + spacing}
        layout={{ flex: 1 }}
        style={style}
      />
    </RowContext.Provider>
  );
}
