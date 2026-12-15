# ReorderableGrid

ReorderableGrid is a recycled grid whose items a person arranges: a home screen of shortcuts, a board of widgets. Touching and holding an item lifts it and turns edit mode on; in edit mode the items rock and a short touch lifts any of them. The item follows the finger across rows, the grid scrolls by itself near its edges, and VoiceOver and TalkBack offer the same moves as actions.

It shares its moves, events, parts and agent actions with `ReorderableList`, and its layout with `Grid`.

## Anatomy

```tsx
import { ReorderableGrid } from "nitro-blocks/reorderable-grid";
import { Text } from "nitro-blocks/text";

const items = [{ key: "mail", label: "Mail" }];
const labels = {
  movePrevious: "Move back",
  moveNext: "Move forward",
  moveToStart: "Move to the first place",
  moveToEnd: "Move to the last place",
  position: (name: string, position: number, total: number) => `${name}, place ${position} of ${total}`,
};
<ReorderableGrid.Root
  items={items}
  label="Shortcuts"
  labels={labels}
  columns={4}
  itemHeight={96}
  renderItem={(item) => (
    <ReorderableGrid.Item>
      <Text>{item.label}</Text>
    </ReorderableGrid.Item>
  )}
/>;
```

| Part | Description |
| --- | --- |
| `Root` | Owns the order, edit mode and the drag; lays items out in recycled rows like `Grid`. |
| `Item` | One tile, returned from `renderItem`. One element named by the record's `label`, with the move actions. Lifts after a rest, rocks in edit mode. |
| `Handle` | An optional grip that starts a drag on touch down, as in `ReorderableList`. |
| `DropIndicator` | The bar beside the tile where the item will land. `Root` draws it. |

## Usage

```tsx
import { useState } from "react";
import { ReorderableGrid, reorderableGridPrimitive } from "nitro-blocks/reorderable-grid";
import type { ReorderLabels } from "nitro-blocks/reorderable-list";
import { Button } from "nitro-blocks/button";
import { Text } from "nitro-blocks/text";

const shortcuts = [
  { key: "mail", label: "Mail" },
  { key: "maps", label: "Maps" },
  { key: "notes", label: "Notes" },
];
const labels: ReorderLabels = {
  movePrevious: "Move back",
  moveNext: "Move forward",
  moveToStart: "Move to the first place",
  moveToEnd: "Move to the last place",
  position: (name, position, total) => `${name}, place ${position} of ${total}`,
};

export function Home() {
  const [order, setOrder] = useState<readonly string[]>(shortcuts.map((item) => item.key));
  const [editing, setEditing] = useState(false);
  const [api] = useState(() => reorderableGridPrimitive.createApi());
  return (
    <ReorderableGrid.Root
      items={shortcuts}
      order={order}
      onReorderRequest={(move) => setOrder(move.order)}
      editing={editing}
      onEditingChange={(next) => setEditing(next)}
      label="Shortcuts"
      labels={labels}
      api={api}
      columns={4}
      itemHeight={96}
      header={
        editing ? (
          <Button.Root
            label="Done"
            onPress={() => {
              api.current?.exitEditMode();
            }}
          />
        ) : null
      }
      renderItem={(item) => (
        <ReorderableGrid.Item>
          <Text>{item.label}</Text>
        </ReorderableGrid.Item>
      )}
    />
  );
}
```

## States

- **Lift**: a 0.5 s rest lifts an item, plays one medium impact and turns edit mode on (`reason: "longPress"`). In edit mode 0.15 s is enough, so a quick swipe still scrolls.
- **Edit mode**: items rock slightly out of step with each other while `jiggle` is true. With reduced motion, or `jiggle={false}`, items show an `accent` outline instead.
- **Target**: the drop indicator stands beside the tile under the finger, on the side the item will take. Right-to-left rows mirror the sides.
- **Edges**: within 64 pt of the top or bottom the grid scrolls by itself.
- **Disabled**: as in `ReorderableList`.

## Controlled

Order and its events are those of `ReorderableList`: `order`/`defaultOrder`, `onReorderRequest`, `onReorderCommit`, `onReorderCancel`, each with `source` and `reason`.

Edit mode is `editing`/`defaultEditing`/`onEditingChange(editing, details)`. `details.source` says who asked, `details.reason` is `longPress` or `command`, and `details.preventDefault()` keeps edit mode as it is. A controlled change reports `requested` until the owner renders.

## Props

### ReorderableGrid.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `readonly ReorderableItem[]` | required | Required. `{ key: string; label: string; disabled?: boolean }` plus your own fields. |
| `renderItem` | `(item, info: ReorderableGridItemInfo) => ReactNode` | required | Required. Returns a `ReorderableGrid.Item`. `info` has `index`, `preview` and `editing`. |
| `itemHeight` | `number` | required | Required. Height of every item in points. |
| `label` | `string` | required | Required. The grid's spoken and agent name. |
| `labels` | `ReorderLabels` | required | Required. Move action names and the position announcement. |
| `columns` | `number` | — | Fixed column count. |
| `minItemWidth` | `number` | `96` | Narrowest item when the grid picks the column count. |
| `spacing` | `number` | `spacing.md` | Points between items and rows. |
| `order` | `readonly string[]` | — | Controlled order of keys. |
| `defaultOrder` | `readonly string[]` | order of `items` | Initial order when uncontrolled. |
| `onReorderRequest` | `(move: ReorderMove, details: ReorderDetails) => void` | — | Before a move; `preventDefault()` refuses. |
| `onReorderCommit` | `(move: ReorderMove, outcome: ReorderOutcome) => void` | — | After a move is accepted. |
| `onReorderCancel` | `(cancel: ReorderCancel) => void` | — | A drag or a move ended without a new order. |
| `editing` | `boolean` | — | Controlled edit mode. |
| `defaultEditing` | `boolean` | `false` | Initial edit mode when uncontrolled. |
| `onEditingChange` | `(editing: boolean, details: EditModeDetails) => void` | — | Before edit mode changes; `preventDefault()` declines. |
| `jiggle` | `boolean` | `true` | Rock items in edit mode. Reduced motion shows an outline instead. |
| `disabled` | `boolean` | `false` | Turns every move off. |
| `header` | `ReactNode` | — | Content above the first row. |
| `footer` | `ReactNode` | — | Content below the last row. |
| `contentPadding` | `Partial<EdgeInsets>` | — | Space inside the scrolling content. |
| `refreshControl` | `RefreshControl` | — | Native pull-to-refresh. |
| `onVisibleRangeChange` | `(range: GridVisibleRange, details: GridRangeDetails) => void` | — | As on `Grid.Root`. |
| `api` | `Controller<ReorderableGridActions>` | — | From `reorderableGridPrimitive.createApi()`. |
| `agentId` | `string` | — | Agent identity of the grid. |
| `styles` | `ReorderableListStyles` | — | Per-part style resolvers, shared with `ReorderableList`. |
| `layout` | `LayoutStyleProps` | — | Layout of the root. |

### ReorderableGrid.Item

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `onPress` | `() => void` | — | Runs on tap and on assistive activation; pass none in edit mode. |
| `hint` | `string` | — | Read after the name. |
| `children` | `ReactNode` | — | The tile's content. |
| `layout` | `LayoutStyleProps` | — | Layout of the tile. |
| `part` | `ReorderableListPart` | `"item"` | Resolve another part's style. |

### ReorderableGrid.Handle

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `layout` | `LayoutStyleProps` | — | Layout of the 44 pt grip. |
| `part` | `ReorderableListPart` | `"handle"` | Resolve another part's style. |

### ReorderableGrid.DropIndicator

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `ReorderableListPart` | `"dropIndicator"` | Resolve another part's style. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `moveBefore`, `moveAfter`, `moveToStart`, `moveToEnd`, `cancel` | as in `ReorderableList` | The same model and statuses. |
| `enterEditMode` | `(source?: ActionSource) => ChangeStatus` | `accepted`, `requested` (controlled), `refused` or `disabled`. |
| `exitEditMode` | `(source?: ActionSource) => ChangeStatus` | As `enterEditMode`. |
| `scrollToKey` | `(key: string, source?: ActionSource) => ActionStatus` | Scrolls the row with `key` to the top; `unavailable` for an unknown key. |

`createEditMode` is the edit mode model as a plain function, for tests; `reorderableGridMetrics` holds the lift times.

## Styles

Styles are those of `ReorderableList` (`ReorderableListStyles`). In a grid, `state.editing` is true in edit mode and `state.outlined` when edit mode shows the outline instead of motion.

```tsx
import { ReorderableGrid } from "nitro-blocks/reorderable-grid";
import type { ReorderableListStyles } from "nitro-blocks/reorderable-list";

const styles: ReorderableListStyles = {
  item: ({ tokens, state }) => ({ style: { opacity: state.active ? 0.3 : 1, borderColor: tokens.colors.accent } }),
};
const labels = {
  movePrevious: "Move back",
  moveNext: "Move forward",
  moveToStart: "Move to the first place",
  moveToEnd: "Move to the last place",
  position: (name: string, position: number, total: number) => `${name}, place ${position} of ${total}`,
};
<ReorderableGrid.Root items={[]} label="Shortcuts" labels={labels} itemHeight={96} styles={styles} renderItem={() => null} />;
```

## Accessibility

- Each item is one element with custom actions from `labels` (one place back, one place forward, first place, last place). VoiceOver and TalkBack users do not need edit mode to move items.
- After a person moves an item, `labels.position` is announced once. Agent and `api` moves are silent.
- Reduced motion turns the rocking off and outlines the items in edit mode; the drop indicator jumps instead of sliding.
- Haptics: one impact on lift and one selection tick on drop, for touch only.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `moveBefore` / `moveAfter` | `{ key: string; target: string }` | Component `ReorderableGrid`, role `grid`, options = items in order. |
| `moveToStart` / `moveToEnd` | `{ key: string }` | |
| `cancel` | none | Ends a drag in progress. |
| `enterEditMode` / `exitEditMode` | none | Waits for a controlled owner's render. |
| `scrollToKey` | `{ key: string }` | |

## Platform notes

Android cancels a drag if scrolling recycles the dragged tile.
