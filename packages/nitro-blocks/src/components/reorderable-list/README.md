# ReorderableList

ReorderableList is a recycled native list whose items a person puts in a new order: favorites, a queue, the controls of a panel. A handle starts the drag on touch down, the list scrolls by itself near its edges, and VoiceOver and TalkBack offer the same moves as actions. Every move is keyed by record ids, so a message that arrives during a drag never sends an item to the wrong place.

Use `ListGroup` for rows that never move, and `ReorderableGrid` when the items are tiles.

## Anatomy

```tsx
import { ReorderableList } from "nitro-blocks/reorderable-list";
import { Text } from "nitro-blocks/text";

const items = [{ key: "inbox", label: "Inbox" }];
const labels = {
  movePrevious: "Move up",
  moveNext: "Move down",
  moveToStart: "Move to top",
  moveToEnd: "Move to bottom",
  position: (name: string, position: number, total: number) => `${name}, position ${position} of ${total}`,
};
<ReorderableList.Root
  items={items}
  itemHeight={52}
  label="Mailboxes"
  labels={labels}
  renderItem={(item) => (
    <ReorderableList.Item>
      <Text>{item.label}</Text>
      <ReorderableList.Handle />
    </ReorderableList.Item>
  )}
/>;
```

| Part | Description |
| --- | --- |
| `Root` | Owns the order and the drag. Renders the renderer's recycled `List`, the floating preview and the drop indicator. |
| `Item` | One record, returned from `renderItem`. One VoiceOver and TalkBack element named by the record's `label`, with the move actions. Fades while it is dragged. |
| `Handle` | The grip that starts a drag on touch down. Hidden from VoiceOver and TalkBack. |
| `DropIndicator` | The line across the gap where the item will land. `Root` draws it; style it with `styles.dropIndicator`. |

## Usage

Strings come from the app's catalog in the person's language; the family has no English defaults.

```tsx
import { useState } from "react";
import { ReorderableList, type ReorderLabels } from "nitro-blocks/reorderable-list";
import { Text } from "nitro-blocks/text";

const items = [
  { key: "inbox", label: "Inbox" },
  { key: "drafts", label: "Drafts" },
  { key: "archive", label: "Archive" },
];
const labels: ReorderLabels = {
  movePrevious: "Move up",
  moveNext: "Move down",
  moveToStart: "Move to top",
  moveToEnd: "Move to bottom",
  position: (name, position, total) => `${name}, position ${position} of ${total}`,
};

export function Mailboxes() {
  const [order, setOrder] = useState<readonly string[]>(items.map((item) => item.key));
  return (
    <ReorderableList.Root
      items={items}
      itemHeight={52}
      order={order}
      label="Mailboxes"
      labels={labels}
      onReorderRequest={(move) => setOrder(move.order)}
      renderItem={(item) => (
        <ReorderableList.Item>
          <Text>{item.label}</Text>
          <ReorderableList.Handle />
        </ReorderableList.Item>
      )}
    />
  );
}
```

`dragActivation="item"` also lets a finger resting on an item (0.45 s) lift it, for rows without a handle.

## States

- **Lifted**: on pickup the item plays one medium impact. A copy of it floats under the finger with the overlay shadow, scaled to 103 %, while the item itself stays in place at a low opacity.
- **Target**: the `accent` drop indicator marks the gap where the item will land and slides there in `motion.duration.fast`. A drop where the item started cancels the drag and hides the indicator.
- **Edges**: within 64 pt of the top or bottom the list scrolls by itself, up to 900 pt per second at the very edge. Scrolling stops on drop, on cancel and on unmount.
- **Dropped**: one selection tick when the move is accepted.
- **Disabled**: an item with `disabled: true` keeps its place and offers no actions; other items can still move around it. `disabled` on `Root` turns every move off.
- **Reduced motion**: the indicator jumps instead of sliding, and the preview keeps its size. The drag still follows the finger.

## Controlled

`order`/`defaultOrder` are arrays of item keys. Keys missing from `items` drop out and new items join at the end, so the order survives data changes.

| Event | When | Payload |
| --- | --- | --- |
| `onReorderRequest` | Before the order changes. `details.preventDefault()` refuses the move. | `ReorderMove` (`key`, `from`, `to`, `previousKey`, `nextKey`, `order`) and `ReorderDetails` (`source`, `reason`). |
| `onReorderCommit` | Once per accepted move: at once when uncontrolled, after the owner renders the new `order` when controlled. | The move and `{ source, reason }`. |
| `onReorderCancel` | A drag ended where it started or was cancelled, the owner refused a move, or the dragged item (or its target) left `items`. | `ReorderCancel` (`key`, `source`, `reason`). |

`source` is `user` (touch, VoiceOver, TalkBack), `agent` or `api`. `ReorderReason` is `drag`, `accessibilityAction` or `command`; `ReorderCancelReason` is `cancel`, `refused` or `itemRemoved`. A controlled move reports `requested` until the owner renders; if the next `order` differs, the move ends as `refused`.

## Props

### ReorderableList.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `items` | `readonly ReorderableItem[]` | required | Required. `{ key: string; label: string; disabled?: boolean }` plus your own fields. |
| `renderItem` | `(item, info: ReorderableItemInfo) => ReactNode` | required | Required. Returns a `ReorderableList.Item`. `info` has `index` and `preview` (the floating copy). |
| `label` | `string` | required | Required. The list's spoken and agent name. |
| `labels` | `ReorderLabels` | required | Required. `movePrevious`, `moveNext`, `moveToStart`, `moveToEnd` and `position(name, position, total)` for the announcement. |
| `order` | `readonly string[]` | — | Controlled order of keys. |
| `defaultOrder` | `readonly string[]` | order of `items` | Initial order when uncontrolled. |
| `onReorderRequest` | `(move: ReorderMove, details: ReorderDetails) => void` | — | Before a move; `preventDefault()` refuses. |
| `onReorderCommit` | `(move: ReorderMove, outcome: ReorderOutcome) => void` | — | After a move is accepted. |
| `onReorderCancel` | `(cancel: ReorderCancel) => void` | — | A drag or a move ended without a new order. |
| `disabled` | `boolean` | `false` | Turns every move off. |
| `dragActivation` | `"handle" \| "item"` | `"handle"` | `item` also lifts an item after a 0.45 s rest. |
| `header` | `ReactNode` | — | Non-reorderable content above the items. |
| `footer` | `ReactNode` | — | Non-reorderable content below the items. |
| `contentPadding` | `Partial<EdgeInsets>` | — | Space inside the scrolling content. |
| `itemHeight` | `number` | required | Required. Height of every item in points. Fixed heights keep drop targets steady. |
| `refreshControl` | `RefreshControl` | — | Native pull-to-refresh of the underlying `List`. |
| `api` | `Controller<ReorderableListActions>` | — | From `reorderableListPrimitive.createApi()`. |
| `agentId` | `string` | — | Agent identity of the list. |
| `styles` | `ReorderableListStyles` | — | Per-part style resolvers. |
| `layout` | `LayoutStyleProps` | — | Layout of the root. |

### ReorderableList.Item

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `onPress` | `() => void` | — | Runs on tap and on VoiceOver or TalkBack activation; makes the item a button. |
| `hint` | `string` | — | Read after the name. |
| `children` | `ReactNode` | — | The item's content, usually with a `Handle`. |
| `layout` | `LayoutStyleProps` | — | Layout of the item. |
| `part` | `ReorderableListPart` | `"item"` | Resolve another part's style. |

### ReorderableList.Handle

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `layout` | `LayoutStyleProps` | — | Layout of the 44 pt grip. |
| `part` | `ReorderableListPart` | `"handle"` | Resolve another part's style. |

### ReorderableList.DropIndicator

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `ReorderableListPart` | `"dropIndicator"` | Resolve another part's style. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `moveBefore` | `(key: string, beforeKey: string, source?: ActionSource) => ChangeStatus` | `accepted` (also when nothing moves), `requested` (controlled), `refused`, `disabled` or `unavailable` (unknown key or target). |
| `moveAfter` | `(key: string, afterKey: string, source?: ActionSource) => ChangeStatus` | As `moveBefore`. |
| `moveToStart` | `(key: string, source?: ActionSource) => ChangeStatus` | As `moveBefore`. |
| `moveToEnd` | `(key: string, source?: ActionSource) => ChangeStatus` | As `moveBefore`. |
| `cancel` | `(source?: ActionSource) => ActionStatus` | Ends the drag in progress and puts the item back; `unavailable` without a drag. |

Controller moves report `reason: "command"`. `createReorder` is the same model as a plain function, for tests.

## Styles

```tsx
import { ReorderableList, type ReorderableListStyles } from "nitro-blocks/reorderable-list";

const styles: ReorderableListStyles = {
  dropIndicator: ({ tokens }) => ({ style: { background: tokens.colors.success } }),
  item: ({ state }) => ({ style: { opacity: state.active ? 0.2 : 1 } }),
};
const labels = {
  movePrevious: "Move up",
  moveNext: "Move down",
  moveToStart: "Move to top",
  moveToEnd: "Move to bottom",
  position: (name: string, position: number, total: number) => `${name}, ${position} of ${total}`,
};
<ReorderableList.Root items={[]} itemHeight={52} label="Queue" labels={labels} styles={styles} renderItem={() => null} />;
```

Parts: `root`, `item`, `handle`, `dropIndicator`, `preview`. Resolvers receive `{ tokens, variant, size, state }` with `state: { disabled; dragging; active; editing; outlined }` (`active` is per item; `editing` and `outlined` belong to `ReorderableGrid`). Custom children opt in with `useReorderableListPart(props, "handle")`. `reorderableListMetrics` holds the handle size, the indicator thickness, the edge zone, the edge speed and the long-press time.

## Accessibility

- Each item is one element named by its record's `label`, with custom actions from `labels`: one place up, one place down, to the top and to the bottom. An edge item only gets the moves it can make; a disabled item gets none.
- After a person moves an item, by drag or by action, `labels.position` is announced once, e.g. "Savings, position 2 of 5". Agent and `api` moves are silent.
- A move keeps the item's cell, so VoiceOver focus stays on the moved item.
- The handle is hidden from assistive technology; the actions replace the gesture.
- Haptics: one impact on pickup and one selection tick on drop, both for touch only.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `moveBefore` / `moveAfter` | `{ key: string; target: string }` | Component `ReorderableList`, role `list`, options = items in order, value = the dragged key or `null`, `busy` during a drag. Waits for a controlled owner's render and reports the outcome. |
| `moveToStart` / `moveToEnd` | `{ key: string }` | |
| `cancel` | none | Ends a drag in progress. |

## Platform notes

Android cancels a drag if scrolling recycles the dragged row.
