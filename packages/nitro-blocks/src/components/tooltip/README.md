# Tooltip

A short label for a control, shown beside it while a finger rests on it, a pointer hovers over it or keyboard focus reaches it. Use it to name icon-only controls or add one line of context. The `rich` variant adds a title, longer text and an optional action, and stays until it is dismissed. Use `Popover` for content a person opens on purpose, and `Toast` for the outcome of an action.

## Anatomy

```tsx
import { Tooltip } from "nitro-blocks/tooltip";
import { IconButton } from "nitro-blocks/icon-button";

export function Anatomy() {
  return (
    <Tooltip.Root
      variant="rich"
      title="Archive"
      content="Moves the conversation out of the inbox. It stays searchable."
      actionLabel="Learn more"
      onAction={() => {}}
      contentSlot={
        <Tooltip.Content>
          <Tooltip.Title />
          <Tooltip.Text />
          <Tooltip.Action />
        </Tooltip.Content>
      }
    >
      <IconButton.Root label="Archive" icon="archivebox" onPress={() => {}} />
    </Tooltip.Root>
  );
}
```

| Part | Description |
| --- | --- |
| `Tooltip.Root` | Wraps the control (the `trigger` part), owns the timing, visibility, controller and agent registration, and adds the tooltip text to the control's spoken hint. |
| `Tooltip.Content` | The bubble's content inside the floating layer. The native host draws the fill, border, shadow and arrow around it. |
| `Tooltip.Title` | A rich tooltip's heading. |
| `Tooltip.Text` | The tooltip text. |
| `Tooltip.Action` | A rich tooltip's action button. Running it closes the tooltip. |

## Usage

```tsx
import { Tooltip } from "nitro-blocks/tooltip";
import { IconButton } from "nitro-blocks/icon-button";

export function ArchiveButton({ archive }: { archive: () => void }) {
  return (
    <Tooltip.Root content="Archive conversation">
      <IconButton.Root label="Archive" icon="archivebox" onPress={archive} />
    </Tooltip.Root>
  );
}
```

## Variants and sizes

- `plain` (default): one or two lines of text on the inverse color (`foreground` fill, `background` text), up to 240 points wide. It never takes a touch: presses pass through to the screen, and it is hidden from VoiceOver and TalkBack because its text is already the control's hint.
- `rich`: a title, text and an optional action on the `overlay` surface with a border and shadow, up to 300 points wide. It is persistent: after a long press, hover or focus it stays until a press outside it, Escape, its action or the controller closes it.

`placement` (`top` by default, or `bottom`, `start`, `end`) is a preference: the tooltip flips to the opposite side when the preferred side lacks room, shifts along the anchor to stay inside the safe area, and its arrow keeps pointing at the control's center. `arrow={false}` draws no arrow.

## States

- **Revealing**: a long press (0.5 s, `longPressDuration`) shows it at once with a light haptic and cancels the control's own press, so the button does not also activate. A hovering pointer (iPad and Android with a mouse or trackpad) or keyboard focus shows it after `delay` (500 ms). Turn each reveal off with `revealOnLongPress`, `revealOnHover` or `revealOnFocus`.
- **Hiding**: a plain tooltip hides `touchDuration` (1500 ms) after the finger lifts, and `closeDelay` (150 ms) after the pointer leaves or focus moves on. A press anywhere outside it hides it at once.
- **Warm-up**: right after one tooltip hides, the next one opens without its delay, so a pointer can sweep across a toolbar.
- **Disabled**: `disabled` shows nothing and removes the hint. A disabled tooltip refuses `open` with `"disabled"`.

## Controlled

```tsx
import { useState } from "react";
import { Tooltip } from "nitro-blocks/tooltip";
import { IconButton } from "nitro-blocks/icon-button";

export function Controlled() {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip.Root content="Pinned to the top" open={open} onOpenChange={(next, details) => {
      if (details.reason !== "overlay") setOpen(next);
    }}>
      <IconButton.Root label="Pin" icon="pin" onPress={() => setOpen(true)} />
    </Tooltip.Root>
  );
}
```

`onOpenChange` receives `details.reason`: `long-press`, `hover` or `focus` when it opens, `timeout`, `overlay`, `escape` or `action` when it closes. Controller and agent calls leave the reason out.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| content | string | required | The tooltip text, also added to the control's spoken hint. |
| title | string | — | A rich tooltip's heading. |
| variant | `"plain" \| "rich"` | plain | Short label, or persistent rich content. |
| actionLabel | string | — | A rich tooltip's action label. |
| onAction | `(details: TooltipChangeDetails) => void` | — | Runs the action; `preventDefault()` keeps the tooltip open. |
| placement | TooltipPlacement | top | Preferred side; it flips when that side lacks room. |
| arrow | boolean | true | Draws an arrow that points at the control. |
| delay | number | 500 | Milliseconds before hover or focus reveals it. |
| closeDelay | number | 150 | Milliseconds before it hides after the pointer leaves or focus moves on. |
| touchDuration | number | 1500 | Milliseconds a plain tooltip stays after a long press ends. |
| longPressDuration | number | 0.5 | Seconds a finger rests before the tooltip shows. |
| revealOnLongPress, revealOnHover, revealOnFocus | boolean | true | Which interactions reveal it. |
| haptics | boolean | true | A light tap when a long press reveals it. |
| open / defaultOpen | boolean | false | Controlled or initial visibility. |
| onOpenChange | `(open: boolean, details: TooltipChangeDetails) => void` | — | Visibility request with its source and reason. |
| disabled | boolean | false | Shows nothing and removes the hint. |
| styles | TooltipStyles | — | Part style resolvers. |
| api | `Controller<TooltipActions>` | — | Controller binding. |
| agentId | string | — | Stable agent identity. |
| contentSlot | ReactNode | default content | Custom bubble content built from the parts below. |
| children | ReactNode | required | The control the tooltip describes. |

### Content

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | TooltipPart | content | Style part to resolve. |
| children | ReactNode | default content | Bubble content. |

### Title, Text, Action

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | TooltipPart | component part | Style part to resolve. |
| children | string | matching Root string | Override the text. |

## Controller API

```tsx
import { useState } from "react";
import { Tooltip, tooltipPrimitive } from "nitro-blocks/tooltip";
import { Button } from "nitro-blocks/button";

export function Teach() {
  const [api] = useState(tooltipPrimitive.createApi);
  return (
    <Tooltip.Root api={api} content="Swipe left to archive">
      <Button.Root label="Show me" onPress={() => { api.current?.open(); }} />
    </Tooltip.Root>
  );
}
```

| Action | Signature | Result |
| --- | --- | --- |
| open | `(source?: ActionSource) => ChangeStatus` | Shows it. `disabled` while the tooltip is disabled. |
| close | `(source?: ActionSource) => ChangeStatus` | Hides it. |

The timing itself is `createTooltipIntent`, a pure function the tests drive with a fake clock; `defaultTooltipTiming` holds the default delays.

## Styles

```tsx
import { Tooltip } from "nitro-blocks/tooltip";
import { IconButton } from "nitro-blocks/icon-button";

<Tooltip.Root
  content="Archive conversation"
  styles={{ text: ({ tokens }) => ({ text: { fontSize: tokens.text.subheadline.fontSize } }) }}
>
  <IconButton.Root label="Archive" icon="archivebox" onPress={() => {}} />
</Tooltip.Root>;
```

Resolvers receive tokens, the variant (`plain` or `rich`), the `md` size, and `open`, `disabled` and `variant` state fields. Parts: `trigger`, `content`, `title`, `text`, `action`. Custom parts inside `Tooltip.Root` resolve their styles with `useTooltipPart(props, "text")`.

## Motion

The bubble grows from its arrow (scale 0.86 to 1, around the point that faces the control), fades in and moves a few points away from the control on `motion.spring.snappy`. It leaves on a shorter, critically damped spring, and a tooltip reopened while it leaves reverses from where it is. With Reduce Motion it only fades. The spring runs natively on the display's frames; JavaScript only flips `open`.

## Accessibility

The tooltip never takes the control's focus or name. Its text (`title. content`) is added to the spoken hint of the first activatable control inside the root, on buttons, icon buttons, chips and any control built on `Semantics`, so VoiceOver and TalkBack read it after the name. A plain tooltip is hidden from assistive technology; a rich one is a named group whose action is a button. VoiceOver's double tap and hold performs the long press. Escape and the VoiceOver escape gesture close a rich tooltip. Keyboard focus on iPad (Full Keyboard Access) and Android reveals it like hover.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| open | None | Shows the tooltip. A controlled owner can decline. |
| close | None | Hides it. |

The agent sees the tooltip with role `tooltip`, its text as the name and `true` or `false` as the value.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Implementation | `UILongPressGestureRecognizer`, `UIHoverGestureRecognizer` and focus updates on the anchor; the bubble is a layer above the window with a `CAShapeLayer` arrow, placed and flipped by the host and moved with the control while it scrolls. | Touch interception with a long-press timer, hover events and the global focus listener on the anchor; the bubble is a view in the activity's decor with a drawn path and elevation. |
| Verification | iOS harness and simulator screenshots. | Builds and runs on the Pixel 7a emulator; hover and keyboard focus need a device with a pointer. |
