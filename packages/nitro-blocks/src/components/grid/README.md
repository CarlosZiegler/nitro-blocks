# Grid

Grid lays out many items in rows of fixed height: photos, swatches, shortcuts. It builds each row as one item of the renderer's recycled native `List`, so only the rows on screen are mounted, and it picks its column count from a fixed number or a minimum item width. A controller scrolls to an item by key, and the grid reports which items are on screen.

Use `ReorderableGrid` when people arrange the items, and a plain `List` for rows of one item each.

## Anatomy

```tsx
import { Grid } from "nitro-blocks/grid";
import { Text } from "nitro-blocks/text";

const items = [{ key: "a" }, { key: "b" }];
<Grid.Root
  items={items}
  label="Swatches"
  itemHeight={72}
  renderItem={(item) => (
    <Grid.Item>
      <Text>{item.key}</Text>
    </Grid.Item>
  )}
/>;
```

| Part | Description |
| --- | --- |
| `Root` | Owns the columns, the recycled rows, scrolling to a key and the visible range. |
| `Item` | The content of one cell. With `label` and `onPress` it is one button for VoiceOver and TalkBack. |

## Usage

```tsx
import { Grid } from "nitro-blocks/grid";
import { Text } from "nitro-blocks/text";

const albums = [{ key: "travel", title: "Travel" }, { key: "family", title: "Family" }];

export function Library() {
  return (
    <Grid.Root
      items={albums}
      label="Library"
      minItemWidth={96}
      itemHeight={96}
      renderItem={(album) => <Grid.Item><Text>{album.title}</Text></Grid.Item>}
    />
  );
}
```

## Layout

- **Columns**: `columns` fixes the count. Without it the grid fits as many columns of at least `minItemWidth` (default 96 pt) as the width allows, with `spacing` between them (default `spacing.md`). Items share the row width equally; the last row keeps the column widths.
- **Rows**: every row is `itemHeight + spacing` tall, which lets the list size rows without measuring them.
- **Resize and rotation**: when the column count changes, the grid keeps the first visible item at the top and reports the new range with `reason: "resize"`.
- **Right to left**: rows follow the layout direction, so the first item of a row sits at the right.
- **Pull to refresh**: pass `refreshControl` as on a `List`.

## Props

### Grid.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `readonly GridItem[]` | required | Required. `{ key: string }` plus your own fields. |
| `renderItem` | `(item, info: GridItemInfo) => ReactNode` | required | Required. Usually returns a `Grid.Item`; `info.index` is the item's position. |
| `itemHeight` | `number` | required | Required. Height of every item in points. |
| `label` | `string` | required | Required. The grid's spoken and agent name. |
| `columns` | `number` | — | Fixed column count. |
| `minItemWidth` | `number` | `96` | Narrowest item when the grid picks the column count. |
| `spacing` | `number` | `spacing.md` | Points between items and between rows. |
| `header` | `ReactNode` | — | Content above the first row; it scrolls with the grid. |
| `footer` | `ReactNode` | — | Content below the last row. |
| `contentPadding` | `Partial<EdgeInsets>` | — | Space inside the scrolling content; the column count leaves the side padding out. |
| `refreshControl` | `RefreshControl` | — | Native pull-to-refresh. |
| `onVisibleRangeChange` | `(range: GridVisibleRange, details: GridRangeDetails) => void` | — | Once per change of the items on screen, with `reason` `scroll`, `resize` or `dataChange`. |
| `api` | `Controller<GridActions>` | — | From `gridPrimitive.createApi()`. |
| `agentId` | `string` | — | Agent identity of the grid. |
| `styles` | `GridStyles` | — | Per-part style resolvers. |
| `layout` | `LayoutStyleProps` | — | Layout of the root. |

### Grid.Item

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Spoken name of a tappable item. Without it the content speaks for itself. |
| `hint` | `string` | — | Read after the name. |
| `onPress` | `() => void` | — | Makes the item a button. |
| `children` | `ReactNode` | — | The cell's content. |
| `layout` | `LayoutStyleProps` | — | Layout inside the cell; the item fills it by default. |
| `style` | `SharedStyleProps` | — | Background, corners and opacity of the item. |
| `part` | `GridPart` | `"item"` | Resolve another part's style. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `scrollToKey` | `(key: string, source?: ActionSource) => ActionStatus` | Scrolls until the row with `key` is at the top; `unavailable` for an unknown key. The list keeps that row in place until the person drags. |
| `visibleRange` | `() => GridVisibleRange` | `first`, `last`, `firstKey`, `lastKey` of the items on screen; `-1` and `undefined` before the first layout. |

`createGrid`, `gridColumns` and `gridRows` are the layout model as plain functions, for tests.

## Styles

```tsx
import { Grid, type GridStyles } from "nitro-blocks/grid";

const styles: GridStyles = {
  item: ({ tokens }) => ({ style: { background: tokens.colors.surface, cornerRadius: tokens.radius.sm } }),
};
<Grid.Root items={[]} label="Swatches" itemHeight={72} styles={styles} renderItem={() => null} />;
```

Parts: `root`, `row`, `item`. Resolvers receive `{ tokens, variant, size, state }` with `state: { columns: number }`.

## Accessibility

- VoiceOver and TalkBack read items in row order. A `Grid.Item` with `label` and `onPress` is one button; content without them is read as it is.
- The grid plays no haptics.
- Recycling keeps only the rows near the screen mounted; scrolling with VoiceOver moves through the list as usual.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `scrollToKey` | `{ key: string }` | Component `Grid`, role `grid`, value = the first visible key. |
