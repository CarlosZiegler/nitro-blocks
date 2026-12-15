# SwipeActions

Wraps any row (including `ListRow.Root` and recycled list items) with native leading and trailing swipe actions. Pan tracking, rubber-band resistance past the last action, full-swipe expansion with a threshold haptic, single-open-row group coordination, scroll-to-close, RTL mirroring, and smooth destructive row collapse run natively on the UI thread with no JavaScript per frame.

Every configured action is also registered as a VoiceOver and TalkBack custom accessibility action so assistive users never need a swipe gesture. Use `SwipeActions` for quick row triage (archive, delete, mark read, pin); use `Menu` for larger command sets or actions that need submenus.

## Installation

See the [installation guide](https://nitroui.zietec.dev/docs/installation/) to add the kit to your app.

## Usage

```tsx
import { ListRow, ListSection } from "nitro-blocks/list-row";
import { SwipeActions } from "nitro-blocks/swipe-actions";

export function InboxRow() {
  return (
    <SwipeActions.Group>
      <ListSection.Root>
        <SwipeActions.Root
          label="Message from Maya Chen"
          leading={[{ id: "unread", label: "Unread", icon: "envelope.badge", tone: "accent" }]}
          trailing={[
            { id: "archive", label: "Archive", icon: "archivebox", tone: "accent" },
            { id: "delete", label: "Delete", icon: "trash", destructive: true },
          ]}
          onAction={(id) => {
            /* handle action */
          }}
          onCollapseComplete={() => {
            /* remove item from state after collapse finishes */
          }}
        >
          <ListRow.Root itemKey="msg-1" label="Maya Chen" description="Weekly design review notes" detail="09:42" />
        </SwipeActions.Root>
      </ListSection.Root>
    </SwipeActions.Group>
  );
}
```

## Anatomy

```tsx
import { SwipeActions } from "nitro-blocks/swipe-actions";

<SwipeActions.Group>
  <SwipeActions.Root
    label="Weekly design review"
    leading={[{ id: "read", label: "Read", icon: "envelope.open", tone: "accent" }]}
    trailing={[
      { id: "archive", label: "Archive", icon: "archivebox", tone: "accent" },
      { id: "delete", label: "Delete", icon: "trash", destructive: true },
    ]}
  >
    <SwipeActions.Content>{/* row content */}</SwipeActions.Content>
  </SwipeActions.Root>
</SwipeActions.Group>;
```

| Part | Description |
| --- | --- |
| `SwipeActions.Group` | Coordinates nested rows so at most one row stays open at a time and exposes `closeAll()`. |
| `SwipeActions.Root` | Native swipe container managing leading/trailing trays, gestures, full-swipe, collapse, and agent actions. |
| `SwipeActions.Content` | Optional styled foreground wrapper for custom row content. |

## Props

### `SwipeActions.Group`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `groupId` | `string` | Generated id | Shared group identifier coordinating single-open-row behavior across nested rows. |
| `api` | `Controller<SwipeActionsGroupActions>` | `undefined` | Imperative group controller created with `swipeActionsGroupPrimitive.createApi()`. |
| `children` | `ReactNode` | `undefined` | Rows or sections coordinated by this group. |

### `SwipeActions.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Required localized accessible name describing the row. |
| `leading` | `readonly SwipeAction[]` | `undefined` | Actions revealed when swiping from the leading edge (mirrored in RTL). |
| `trailing` | `readonly SwipeAction[]` | `undefined` | Actions revealed when swiping from the trailing edge (mirrored in RTL). |
| `openEdge` | `SwipeEdge` | `undefined` | Controlled open tray (`"none" \| "leading" \| "trailing"`). |
| `defaultOpenEdge` | `SwipeEdge` | `"none"` | Initial uncontrolled open tray. |
| `onOpenChange` | `(edge: SwipeEdge, details: ActionDetails) => void` | `undefined` | Called when the open edge changes from user gesture, scroll, group close, controller, or agent. |
| `onAction` | `(actionId: string, details: SwipeActionDetails) => void` | `undefined` | Called when an action triggers via tap, full-swipe, accessibility, controller, or agent. |
| `onCollapseComplete` | `(actionId: string) => void` | `undefined` | Called after the native exit animation. Remove the item from the list data here. |
| `groupId` | `string` | Nearest group or `"default"` | Explicit native coordinator group identifier. |
| `variant` | `"filled" \| "soft"` | `"filled"` | Semantic color style of the revealed action tiles. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Action tile width and caption scale (`68`, `76`, or `88` pt). |
| `actionWidth` | `number` | By `size` | Explicit width per action tile in points/dp. Visible tiles stay at least 44 points/dp wide. Actions that cannot fit are available in the overflow menu and as accessibility actions. |
| `overflowLabel` | `string` | `"More actions"` | Localized accessible label for the ellipsis button, which opens a menu for actions that do not fit. |
| `fullSwipeLeading` | `boolean` | `true` | Allows pulling past threshold to trigger `leading[0]` with a threshold haptic. |
| `fullSwipeTrailing` | `boolean` | `true` | Allows pulling past threshold to trigger `trailing[0]` with a threshold haptic. |
| `fullSwipeThreshold` | `number` | `0.55` | Fraction of row width (`0.35`–`0.9`) where full-swipe arms. |
| `closeOnScroll` | `boolean` | `true` | Closes an open row automatically when an enclosing scroll view scrolls. |
| `disabled` | `boolean` | `false` | Disables swipe gestures, action taps, custom accessibility actions, and controller/agent calls. |
| `reducedMotion` | `boolean` | `false` | Local reduced motion override combined with `theme.reducedMotion`. |
| `styles` | `SwipeActionsStyles` | `undefined` | Per-part style overrides. |
| `api` | `Controller<SwipeActionsActions>` | `undefined` | Imperative row controller created with `swipeActionsPrimitive.createApi()`. |
| `agentId` | `string` | `undefined` | Stable agent identity when rendered in recyclable list rows. |
| `layout` | `SharedViewProps["layout"]` | `undefined` | Additional layout props merged onto the root container. |
| `children` | `ReactNode` | `undefined` | Wrapped row content. |

### `SwipeActions.Content`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `SwipeActionsPart` | `"content"` | Overrides the style slot resolved from `styles`. |
| `layout` | `SharedViewProps["layout"]` | `undefined` | Additional layout props merged onto the content wrapper. |
| `children` | `ReactNode` | `undefined` | Row content rendered inside the wrapper. |

## Variants and sizes

`variant` selects `"filled"` (default solid semantic intent fills) or `"soft"` (tinted soft fills with foreground contrast). `size` selects `"sm"` (68 pt action tiles), `"md"` (76 pt, default), or `"lg"` (88 pt).

```tsx
import { ListRow } from "nitro-blocks/list-row";
import { SwipeActions } from "nitro-blocks/swipe-actions";

<SwipeActions.Root
  label="Release notes draft"
  variant="soft"
  size="sm"
  trailing={[{ id: "snooze", label: "Snooze", icon: "bell.slash", tone: "warning" }]}
>
  <ListRow.Root itemKey="draft-1" label="Release notes draft" />
</SwipeActions.Root>;
```

## States

Pass `disabled` to lock swipe gestures, action taps, accessibility custom actions, controller calls, and agent actions. Destructive actions (`destructive: true` or `collapseOnTrigger: true`) run a native exit animation. On Android the renderer then sets the row height to zero. Use `onCollapseComplete` to remove the item and release its slot in a recycled list.

```tsx
import { ListRow } from "nitro-blocks/list-row";
import { SwipeActions } from "nitro-blocks/swipe-actions";

<SwipeActions.Root
  label="Locked legal notice"
  trailing={[{ id: "delete", label: "Delete", destructive: true }]}
  disabled
>
  <ListRow.Root itemKey="legal-1" label="Locked legal notice" disabled />
</SwipeActions.Root>;
```

## Controlled

Pass `openEdge` (`"none" | "leading" | "trailing"`) and `onOpenChange` to control which tray is open. Call `details.preventDefault()` inside `onAction` or an action's `onPress` to decline an action without collapsing or closing the row.

```tsx
import { useState } from "react";
import { ListRow } from "nitro-blocks/list-row";
import { SwipeActions, type SwipeEdge } from "nitro-blocks/swipe-actions";

export function ControlledSwipeRow() {
  const [openEdge, setOpenEdge] = useState<SwipeEdge>("none");

  return (
    <SwipeActions.Root
      label="Design digest"
      openEdge={openEdge}
      onOpenChange={setOpenEdge}
      trailing={[{ id: "archive", label: "Archive", tone: "accent" }]}
    >
      <ListRow.Root itemKey="digest-1" label="Design digest" />
    </SwipeActions.Root>
  );
}
```

## Styles

Style resolvers receive `{ tokens, variant, size, state }` where `state` is `{ openEdge: SwipeEdge; collapsed: boolean; disabled: boolean; hasLeading: boolean; hasTrailing: boolean }`.

```tsx
import { SwipeActions } from "nitro-blocks/swipe-actions";

<SwipeActions.Root
  label="Styled row"
  trailing={[{ id: "archive", label: "Archive" }]}
  styles={{
    action: () => ({ layout: { width: 84 } }),
  }}
/>;
```

Custom children inside `SwipeActions.Root` resolve styles with `useSwipeActionsPart(props, "content")`.

## Controller API

```tsx
import {
  SwipeActions,
  swipeActionsGroupPrimitive,
  swipeActionsPrimitive,
} from "nitro-blocks/swipe-actions";

const groupApi = swipeActionsGroupPrimitive.createApi();
const rowApi = swipeActionsPrimitive.createApi();

<SwipeActions.Group api={groupApi}>
  <SwipeActions.Root
    label="Inbox item"
    trailing={[{ id: "archive", label: "Archive", tone: "accent" }]}
    api={rowApi}
  />
</SwipeActions.Group>;

rowApi.current?.open("trailing");
rowApi.current?.trigger("archive");
groupApi.current?.closeAll();
```

| Action | Signature | Result |
| --- | --- | --- |
| `open` | `(edge: "leading" \| "trailing", source?: ActionSource) => ChangeStatus` | Opens the requested tray (`"unavailable"` if that edge has no actions). |
| `close` | `(source?: ActionSource) => ChangeStatus` | Closes an open tray. |
| `trigger` | `(actionId: string, source?: ActionSource) => ActionStatus` | Runs an action by id, collapsing or closing unless prevented. |
| `collapse` | `(actionId?: string, source?: ActionSource) => ActionStatus` | Animates the row out and collapses its layout. |
| `reset` | `(source?: ActionSource) => ActionStatus` | Restores a collapsed row to its natural height and closed state. |
| `closeAll` | `(source?: ActionSource) => void` | Group action closing every open row registered in `SwipeActions.Group`. |

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `openLeading` | none | Registered when `leading` has actions. |
| `openTrailing` | none | Registered when `trailing` has actions. |
| `close` | none | Closes the active tray. |
| `trigger` | `string` (action id) | Invokes the action; prompts for `action.confirm` when provided. |

Open state is redacted inside a secret `AgentScope`.

## Accessibility

Every leading and trailing action is exposed as a `UIAccessibilityCustomAction` on iOS (VoiceOver Actions rotor) and an `AccessibilityNodeInfo.AccessibilityAction` on Android (TalkBack Actions menu), so no functionality requires a swipe gesture. On iOS swipe actions are appended to existing actions on focused views and virtual elements, such as RangeSlider thumbs. Action trays stay hidden from screen-reader focus while closed and become focusable when open. Under Reduce Motion, springs and horizontal exit travel collapse to instant transitions.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Implementation | Native `UIView` host with `UIPanGestureRecognizer`, rubber-band resistance, spring settle, KVO scroll-to-close, `NLSetHeight` collapse, and `UIAccessibilityCustomAction` on the focused content element. | Native `NitroViewGroup` host with touch-slop pan interception, `VelocityTracker`, `ViewTreeObserver` scroll-to-close, renderer-managed row height after native exit, and `AccessibilityAction`. |

## Related

- [`ListGroup`](../list-row/README.md)
- [`Menu`](../menu/README.md)
