# DataTable

DataTable shows records in columns on a phone: a sticky header, an optional sticky first column, sideways scrolling, sorting, selection, paging or infinite loading, and stacked cards when the screen is narrow. Rows are recycled native cells with a fixed height, so 10,000 rows scroll at full frame rate. Use ListGroup for settings and short lists of records, and Grid for tiles.

## Anatomy

```tsx
import { DataTable, type DataTableLabels } from "nitro-blocks/data-table";

declare const labels: DataTableLabels;
type Invoice = { id: string; customer: string; amount: number };
const rows: Invoice[] = [];

<DataTable.Root
  label="Invoices"
  labels={labels}
  columns={[
    { key: "customer", header: "Customer", sortable: true },
    { key: "amount", header: "Amount", sortable: true, format: { style: "currency", currency: "EUR" } },
  ]}
  rows={rows}
  rowKey={(row) => row.id}
/>;
```

| Part | Description |
| --- | --- |
| `root` | The table: header, rows, the status area and the page bar. |
| `header` / `headerCell` / `headerText` / `sortIndicator` | The header row outside the list, so it never scrolls away. A sortable header cell is a button with a chevron that turns with the direction. |
| `row` / `cell` / `cellText` | One recycled row and its cells. |
| `selection` | The checkbox column in `multiple` selection mode. |
| `card` / `cardTitle` / `cardField` / `cardLabel` / `cardValue` | The stacked card a row becomes on a narrow screen. |
| `footer` | The loader below the last row while more rows load. |
| `pagination` | The page bar: previous, page indicator, next. |
| `status` | The loading, empty and error area. |

## Usage

Strings come from the app's catalog in the person's language; the family has no English defaults.

```tsx
import { useState } from "react";
import { DataTable, type DataTableLabels, type DataTableSort } from "nitro-blocks/data-table";

const labels: DataTableLabels = {
  sortedAscending: "Sorted ascending",
  sortedDescending: "Sorted descending",
  sortHint: "Sorts the table",
  sortAnnouncement: (header, direction) => (direction ? `Sorted by ${header}, ${direction}` : `${header} unsorted`),
  selectRow: (row) => `Select ${row}`,
  selectAll: "Select all rows",
  someSelected: "Some selected",
  rowPosition: (position, total) => `Row ${position} of ${total}`,
  loading: "Loading",
  emptyTitle: "No invoices",
  errorTitle: "Invoices could not load",
  retry: "Try again",
  page: (page, pages) => `Page ${page} of ${pages}`,
  previousPage: "Previous page",
  nextPage: "Next page",
  rowActions: (row) => `Actions for ${row}`,
  cancel: "Cancel",
};

type Invoice = { id: string; customer: string; amount: number };
const rows: Invoice[] = [
  { id: "1", customer: "Acme", amount: 1200 },
  { id: "2", customer: "Globex", amount: 640 },
];

export function Invoices() {
  const [sort, setSort] = useState<DataTableSort | null>(null);
  const [selected, setSelected] = useState<readonly string[]>([]);
  return (
    <DataTable.Root
      label="Invoices"
      labels={labels}
      columns={[
        { key: "customer", header: "Customer", minWidth: 140, sortable: true },
        { key: "amount", header: "Amount", sortable: true, format: { style: "currency", currency: "EUR" } },
      ]}
      rows={rows}
      rowKey={(row) => row.id}
      sort={sort}
      onSortChange={setSort}
      selectionMode="multiple"
      selectedKeys={selected}
      onSelectionChange={setSelected}
      stickyFirstColumn
    />
  );
}
```

## Layout

A column has a `key`, a `header` and, optionally, how it reads, shows, sizes and sorts its values.

- **Width**: `width` fixes a column. Without it the column starts at `minWidth` (96 pt by default) and shares the spare width by `grow` (1 by default). When the minimums are wider than the screen, the table scrolls sideways under the fixed header.
- **Alignment**: numbers align to the end and everything else to the start. `align` overrides it.
- **Formatting**: `format` takes `Intl.NumberFormat` options for numbers (currency, percent, decimals), or a function that returns the cell's text. Dates show in the locale's short form. `locale` on `Root` picks the formatting locale.
- **Values**: `value(row)` reads a computed value; by default the cell reads `row[key]`.
- **Sorting**: `sortable` makes the header a button. A press sorts ascending, then descending, then not at all. Sorting is stable, numbers and dates compare as values, text compares with the locale's collation, and empty values stay last. `compare` replaces the comparison. With `manualSorting` the app sorts `rows` itself, for example on a server.

`presentation` is `auto` (default), `table` or `cards`. In `auto`, a table narrower than `cardBreakpoint` (520 pt) shows each row as a card: the first column as the title and every other column as a labeled field.

## Variants and sizes

`variant` is `plain` (hairlines between rows, the default) or `striped` (every other row tinted). `density` is `compact`, `standard` (default) or `comfortable`; every row keeps at least a 44 pt target and grows with Dynamic Type.

## States

- **Loading**: `status="loading"` without rows shows skeleton rows. With rows, the rows stay.
- **Empty**: `status="ready"` without rows shows an empty state with `labels.emptyTitle` and `labels.emptyDescription`.
- **Error**: `status="error"` shows `labels.errorTitle`, `labels.errorDescription` and, with `onRetry`, a retry button.
- **Loading more**: `onEndReached` is called when the person scrolls within 320 pt of the last row while `hasMore` is true. `loadingMore` shows a spinner below the last row and holds further calls.
- **Disabled**: `disabled` dims the rows and refuses sorting, selection, paging, presses and actions from every source.

## Controlled

`sort`, `selectedKeys` and `page` are controlled with their `on…Change` callbacks, or uncontrolled with `defaultSort`, `defaultSelectedKeys` and `defaultPage`. Every callback receives `details.source` (`"user"`, `"agent"` or `"api"`), and `details.preventDefault()` declines the change.

- **Selection**: `selectionMode` is `none` (default), `single` or `multiple`. In `multiple` mode each row has a checkbox and the header has a select-all checkbox that shows mixed when some rows are selected. In `single` mode a row press selects the row. With `onRowPress`, a press runs the handler and selection stays on the checkbox and the assistive action.
- **Paging**: `pageSize` splits the rows into pages with a page bar. `page`, `defaultPage` and `onPageChange` control it. When the app loads one page at a time, pass that page as `rows` and the full count as `totalRows`.
- **Row actions**: `rowActions` (a list, or a function of the row) adds a trailing button that opens an action sheet. Destructive actions show in red. `onRowAction(row, key, details)` runs the chosen one.

## Props

### DataTable.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | The table's spoken and agent name. |
| `labels` | `DataTableLabels` | required | Localized words: sort states, checkbox names, row position, states, page bar and action names. |
| `columns` | `readonly DataTableColumn<Row>[]` | required | The columns, in order. The first one names each row. |
| `rows` | `readonly Row[]` | required | The records. |
| `rowKey` | `(row: Row) => string` | required | A record id. Selection, actions and the sort animation follow it. |
| `rowLabel` | `(row: Row) => string` | first column | What a row is called in checkbox and menu names. |
| `locale` | `string` | device | Formatting locale for numbers and dates. |
| `variant` | `"plain" \| "striped"` | `"plain"` | Row separators or stripes. |
| `density` | `"compact" \| "standard" \| "comfortable"` | `"standard"` | Row height and cell padding. |
| `stickyFirstColumn` | `boolean` | `false` | Keeps the first column and the selection column in place while the others scroll sideways. |
| `presentation` | `"auto" \| "table" \| "cards"` | `"auto"` | Table, cards, or cards below `cardBreakpoint`. |
| `cardBreakpoint` | `number` | `520` | Width in points below which `auto` shows cards. |
| `sort` / `defaultSort` | `DataTableSort \| null` | `null` | Controlled or initial sort: `{ column, direction }`. |
| `onSortChange` | `(sort, details) => void` | — | A sort request with its source. |
| `manualSorting` | `boolean` | `false` | The app sorts `rows`; the table only reports the request. |
| `selectionMode` | `"none" \| "single" \| "multiple"` | `"none"` | How rows are selected. |
| `selectedKeys` / `defaultSelectedKeys` | `readonly string[]` | `[]` | Controlled or initial selection. |
| `onSelectionChange` | `(keys, details) => void` | — | A selection request with its source. |
| `pageSize` | `number` | — | Rows per page. Without it the table scrolls through every row. |
| `page` / `defaultPage` | `number` | `1` | Controlled or initial page. |
| `onPageChange` | `(page, details) => void` | — | A page request with its source. |
| `totalRows` | `number` | — | The full count when `rows` holds one page loaded by the app. |
| `status` | `"ready" \| "loading" \| "error"` | `"ready"` | Rows, placeholders or the error state. |
| `onRetry` | `() => void` | — | Shows a retry button in the error state. |
| `onEndReached` / `hasMore` / `loadingMore` | `() => void` / `boolean` / `boolean` | — / `false` / `false` | Infinite loading. |
| `onRowPress` | `(row, details) => void` | — | Makes each row a button. |
| `rowActions` / `onRowAction` | `DataTableRowAction[] \| (row) => DataTableRowAction[]` / `(row, action, details) => void` | — | The row's action sheet. |
| `refreshControl` | `RefreshControl` | — | Native pull-to-refresh on the rows. |
| `disabled` | `boolean` | `false` | Refuses every change and press. |
| `styles` | `DataTableStyles` | — | Part style resolvers. |
| `api` | `Controller<DataTableActions>` | — | The controller. |
| `agentId` | `string` | — | Stable agent identity. |
| `layout` | `SharedViewProps["layout"]` | — | Layout of the root. |

### DataTableColumn

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `key` | `string` | required | Column id and the default field. |
| `header` | `string` | required | The visible header and the name each cell is announced with. |
| `width` / `minWidth` / `grow` | `number` | — / `96` / `1` | Fixed width, or a flexible width with its share of spare space. |
| `align` | `"start" \| "center" \| "end"` | by value | Cell alignment. |
| `sortable` | `boolean` | `false` | The header sorts the table. |
| `value` | `(row) => DataTableCellValue` | `row[key]` | Reads the cell's value. |
| `format` | `Intl.NumberFormatOptions \| (value, row) => string` | — | The cell's text. |
| `compare` | `(a, b) => number` | by value | Sort comparison. |

## Controller API

```tsx
import { useState } from "react";
import { DataTable, dataTablePrimitive, type DataTableLabels } from "nitro-blocks/data-table";

declare const labels: DataTableLabels;

export function Orders() {
  const [api] = useState(dataTablePrimitive.createApi);
  return (
    <DataTable.Root
      api={api}
      label="Orders"
      labels={labels}
      columns={[{ key: "id", header: "Order", sortable: true }]}
      rows={[{ id: "A-1" }, { id: "A-2" }]}
      rowKey={(row) => row.id}
      selectionMode="multiple"
    />
  );
}
```

| Action | Signature | Result |
| --- | --- | --- |
| `sort` | `(column: string, direction?: DataTableSortDirection, source?: ActionSource) => ChangeStatus` | Without a direction, cycles like a header press. `unavailable` for a column that does not sort. |
| `clearSort` | `(source?) => ChangeStatus` | Removes the sort. |
| `select` / `deselect` / `toggleRow` | `(key: string, source?) => ChangeStatus` | `unavailable` without a selection mode or for an unknown key. |
| `selectAll` / `clearSelection` | `(source?) => ChangeStatus` | `selectAll` requires `multiple` mode and preserves other pages with server paging. The header clears only the loaded page in this mode. `clearSelection` clears every selected key. |
| `setPage` / `nextPage` / `previousPage` | `(page?: number, source?) => ChangeStatus` | `unavailable` without `pageSize`. Pages are clamped. |
| `pressRow` | `(key: string, source?) => ActionStatus` | Runs `onRowPress`. |
| `rowAction` | `(key: string, action: string, source?) => ActionStatus` | Runs `onRowAction` for one of the row's actions. |
| `scrollToRow` | `(key: string, source?) => ChangeStatus` | Turns to the page that holds the row and centers it after the page commits. A controlled page change returns `requested`. |

Controlled changes return `requested` until the owner renders the new value.

## Styles

Set app-wide defaults with `createTheme({ components: { dataTable: { parts: … } } })`. Use the table density as the theme's size key. Instance styles take precedence.

```tsx
import { DataTable, type DataTableLabels, type DataTableStyles } from "nitro-blocks/data-table";

declare const labels: DataTableLabels;
const styles: DataTableStyles = {
  headerText: ({ tokens }) => ({ text: { color: tokens.colors.foreground } }),
  row: ({ tokens, state }) => ({ style: { background: state.selected ? tokens.colors.successSoft : tokens.colors.background } }),
};

<DataTable.Root label="Team" labels={labels} columns={[{ key: "name", header: "Name" }]} rows={[]} rowKey={(row: { id: string }) => row.id} styles={styles} />;
```

Resolvers receive `{ tokens, variant, size, state }`, where `size` is the density and `state` is `{ density, selected, cards, sticky, align, odd, disabled }`. `selected` is true for selected rows and for the sorted header cell; `sticky` marks the cells of the sticky column, which need an opaque background.

## Accessibility

- Each row is one element. VoiceOver and TalkBack read every cell with its column header ("Customer: Acme, Amount: €1,200.00"), then the hint from `labels.rowPosition` ("Row 3 of 120"), and the selected state.
- Header cells are headings. A sortable header is a button whose value is `labels.sortedAscending` or `labels.sortedDescending`, with `labels.sortHint` as its hint. After a person sorts, `labels.sortAnnouncement` is announced once.
- With `onRowPress`, a row is a button and selection moves to a custom action named by `labels.selectRow`. Row actions are custom actions too, so a screen reader reaches them without the trailing button.
- Checkboxes, the page bar and the action button keep 44 pt targets and have localized names.
- Haptics: a selection tick when a finger sorts or toggles a row. Assistive, agent and API changes are silent.
- Reduce Motion: rows move to their sorted places without animation and the sort chevron turns at once.

## Agent API

Component `DataTable`, role `table`. `value` is the sort (`"amount descending"`) or `null`; `options` are the rows on screen or on the current page, up to 100, with their keys and names.

| Action | Arguments | Notes |
| --- | --- | --- |
| `sort` | `{ column: string; direction?: "ascending" \| "descending" }` | Waits for a controlled owner. |
| `clearSort` | none | |
| `select` / `deselect` | `{ key: string }` | Waits for a controlled owner. |
| `selectAll` / `clearSelection` | none | |
| `setPage` | `{ page: number }` | |
| `pressRow` | `{ key: string }` | |
| `rowAction` | `{ key: string; action: string }` | A destructive action asks a person to confirm first. |
| `scrollToRow` | `{ key: string }` | |

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Rows | The renderer's recycled `UICollectionView` list with fixed row heights. A sort applies a snapshot that keeps each row's identity, so visible rows slide to their new places (up to 2,000 rows; larger tables reorder at once). | The renderer's `RecyclerView`; same snapshot model. |
| Sideways scrolling | A horizontal `UIScrollView` holds the header and the row list, so they scroll together; the header stays above the rows. | `HorizontalScrollView`, same structure. |
| Sticky column | `NativeStickyOffset` follows the horizontal offset with a translation on the UI thread. | `NativeStickyOffset` follows `scrollX` through the view tree's scroll listener. |
| Infinite loading | `NativeScrollEdges` observes the collection view's offset and content size and reports only when the end zone is entered, or when content grows inside it. | `NativeScrollEdges` reads the `RecyclerView` scroll range on scroll and layout changes. |
