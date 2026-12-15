# Toast

Toast announces a brief outcome with an optional action. Use Alert when the message should stay inline, or Dialog when the user has to make a decision.

## Anatomy

```tsx
import { Toast, createToaster } from "nitro-blocks/toast";

const toaster = createToaster();
<Toast.Region toaster={toaster} dismissLabel="Dismiss"
  renderItem={(toast) => (
    <Toast.Item key={toast.id} toast={toast}>
      <Toast.Icon />
      <Toast.Message />
      <Toast.Action />
      <Toast.Dismiss />
    </Toast.Item>
  )}
/>;
```

| Part | Description |
| --- | --- |
| Region | Positions the active stack, subscribes to the store and announces each revision. |
| Item | Glass or opaque toast chrome and agent identity. |
| Icon | Decorative intent glyph. |
| Message | Outcome text. |
| Action | Optional named action. |
| Dismiss | Named button to remove the toast. |

## Usage

```tsx
import { useState } from "react";
import { Button } from "nitro-blocks/button";
import { Toast, createToaster } from "nitro-blocks/toast";

export function SaveDraft() {
  const [toaster] = useState(createToaster);
  return (
    <>
      <Button.Root label="Save draft" onPress={() => {
        toaster.show({ message: "Draft saved", intent: "success" });
      }} />
      <Toast.Region toaster={toaster} dismissLabel="Dismiss" />
    </>
  );
}
```

## Variants and sizes

Intents are `default`, `accent`, `success`, `warning` and `danger`. Each has an icon, and `icon` can override it with an SF Symbol. The existing `variant` option also accepts `info` and `error` as aliases. Width follows the Region and height follows content. Set placement to `top` or `bottom`.

## States

A toast can be timed, persistent or actionable. A disabled action remains visible and blocks dispatch. Identical passive messages refresh their timer. A same-ID update keeps the toast in its place on screen, does not enter again and gets a new agent identity. A new toast fades in and rises `motion.enterOffset` over `motion.duration.enter`. A dismissed or expired toast leaves the store at once, so its action, focus and agent control are gone, and fades out in its slot over `motion.duration.exit`; its neighbours then slide with `spring.snappy`. With reduced motion the stack is static: entry and exit are immediate.

## Controlled

Keep a stable toaster in the owner. Use `subscribe` and `getSnapshot` to read the current queue. Use `show`, `dismiss` or `dismissAll` to change it. Toast.Region subscribes automatically and accepts controlled placement.

## Liquid Glass

Toast chrome uses `MaterialView` over the screen. It uses the opaque `overlay` surface when glass is off, unavailable or transparency is reduced.

## Props

### Region

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| toaster | Toaster | required | Store to render. |
| placement | ToastPlacement | bottom | Edge of the region's parent. |
| layout | `SharedViewProps["layout"]` | — | Position overrides, including safe area offsets. |
| dismissLabel | string | Dismiss | Default localized dismiss label. |
| styles | ToastStyles | — | Part style resolvers. |
| api | `Controller<ToastActions>` | — | Controller binding. |
| onAnnounce | `(message: string, toast: ToastRecord) => void` | native announce | Announcement override. |
| renderItem | `(toast: ToastRecord) => ReactNode` | default Item | Custom item renderer. |
| children | ReactNode | active items | Custom region body. |

### Item

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| toast | ToastRecord | required | Current queue record. |
| part | ToastPart | item | Style part to resolve. |
| layout | `SharedViewProps["layout"]` | — | Layout overrides. |
| dismissLabel | string | Region label | Dismiss button name when the record has none. |
| agentId | string | toast ID | Base for revision-scoped agent identity. |
| styles | ToastStyles | Region styles | Item style overrides. |
| children | ReactNode | Icon, Message, Action, Dismiss | Custom anatomy. |

### Icon, Message, Action, Dismiss

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | ToastPart | component part | Style part to resolve. |
| children | string or ReactNode | configured content | Message accepts a string. Action and Dismiss accept custom children. |
| label | string | item dismiss label | Accessible name override for Dismiss. |

### ToastInput

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| id | string | generated | Stable ID. Showing the same ID again updates that toast in place with a new revision. |
| message | string | required | Outcome text. |
| intent | ToastIntent | default | Intent of the icon and colors. Takes precedence over `variant`. |
| variant | ToastVariant | — | Older form of `intent` that also accepts `info` and `error`. |
| icon | string | intent symbol | SF Symbol that replaces the intent icon on iOS. |
| durationMs | number | `toastDurationMs(message, hasAction)` | Time before automatic dismissal. Zero, a negative or a non-finite value keeps the toast until it is dismissed. |
| persistent | boolean | false | Keeps the toast until it is dismissed. Overrides `durationMs`. |
| secret | boolean | false | Hides the message and action from the agent. |
| dismissLabel | string | Item or Region label | Dismiss button name for this toast. |
| action | ToastActionConfig | — | Optional action button. |
| onDismiss | `(details: ActionDetails) => void` | — | Runs before the timer, Dismiss, `dismiss`, `dismissAll` or the agent removes the toast. `details.preventDefault()` keeps it. Not called when an accepted action or `maxVisible` removes the toast. |

`toastDurationMs(message, hasAction)` gives the default duration: 2.5 s plus 40 ms per character, capped at 7 s, and at least 5 s when the toast has an action.

### ToastActionConfig

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| id | string | required | Action ID for `pressAction` and the agent `press`. |
| label | string | required | Visible and spoken name. |
| disabled | boolean | false | Keeps the action visible but blocks dispatch. |
| keepOpen | boolean | false | Keeps the toast after an accepted press. |
| confirm | Confirmation | — | Localized confirmation for the agent `press`. |
| onPress | `(details: ActionDetails) => void` | required | Runs the action. `details.preventDefault()` declines it and keeps the toast. |

### ToasterOptions

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| maxVisible | number | 3 | Most toasts kept at once, at least 1. A new toast removes the oldest. |
| schedule | `(callback: () => void, ms: number) => unknown` | `setTimeout` | Starts a dismissal timer. Replace it for tests or a custom clock. |
| cancel | `(handle: unknown) => void` | `clearTimeout` | Cancels a handle returned by `schedule`. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| show | `(input: ToastInput, source?: ActionSource) => string` | Enqueues or refreshes a toast and returns its ID. |
| dismiss | `(id: string, source?: ActionSource) => ActionStatus` | Removes a toast unless the handler vetoes it. |
| dismissAll | `(source?: ActionSource) => void` | Attempts to dismiss every active toast. |
| pressAction | `(id: string, actionId: string, source?: ActionSource) => ActionStatus` | Runs the enabled action and dismisses by default. |
| getItems | `() => readonly ToastRecord[]` | Reads the active queue. |

`createToaster(options)` returns a `Toaster` with the same actions plus `subscribe`, `getSnapshot` and `dispose()`. `dispose()` cancels every pending timer, empties the queue and removes all listeners without notifying them.

## Styles

```tsx
import { Toast, createToaster } from "nitro-blocks/toast";

<Toast.Region toaster={createToaster()}
  styles={{ item: ({ tokens }) => ({ style: { cornerRadius: tokens.radius.sheet } }) }} />;
```

Resolvers receive tokens, the current variant, `content` size and the fields `count`, `hasError`, `glass` and `hasAction`.

Custom parts inside `Toast.Item` resolve their styles with `useToastPart(props, "message")`.

## Accessibility

The region announces each new message once. Dismiss and action are named buttons, and the icon stays decorative. Success, warning and danger may play matching notification haptics when `show` receives the user source.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| dismiss | None | Removes the current toast revision. |
| press | { actionId: string } | Runs the enabled action. Supports an optional localized confirmation. |

Secret toasts hide message content and actions from the agent.

## Platform notes

Android uses text glyphs in place of iOS intent symbols.
