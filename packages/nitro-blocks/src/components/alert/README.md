# Alert

Alert is an inline callout for a result the person should see next to the work, not later in a toast. Use it for a saved confirmation, a warning, or a failure that stays on the page. Put an optional action under the copy and a dismiss control when the person can put it away.

## Anatomy

```tsx
import { Alert } from "nitro-blocks/alert";

<Alert.Root title="Library saved" description="Your changes are on this device." intent="success">
  <Alert.Message>
    <Alert.Indicator />
    <Alert.Title />
    <Alert.Description />
  </Alert.Message>
  <Alert.Action />
  <Alert.CloseButton />
</Alert.Root>
```

| Part | Description |
| --- | --- |
| `Root` | The callout. Renders nothing while it is closed. |
| `Message` | Groups the title and description as one `alert`. |
| `Indicator` | The intent icon. |
| `Title` | The short heading. |
| `Description` | The supporting sentence. |
| `Action` | Slot for one action, such as a button. |
| `CloseButton` | Dismiss control. Rendered only when `onClose` is set. |

The default layout keeps the message and the close button as separate accessibility elements, so VoiceOver can reach Dismiss.

## Usage

```tsx
import { Alert } from "nitro-blocks/alert";

export function Saved() {
  return (
    <Alert.Root
      title="Library saved"
      description="Your changes are on this device."
      intent="success"
      variant="soft"
    />
  );
}
```

## Variants and sizes

`intent` is `default`, `accent`, `success`, `warning`, or `danger`. `variant` is `soft` (default), `solid`, or `outline`. The only size is `md`.

Icons: `info.circle.fill`, `sparkles`, `checkmark.circle.fill`, `exclamationmark.triangle.fill`, and `exclamationmark.octagon.fill`. Pass `symbol` to replace the icon.

```tsx
import { Alert } from "nitro-blocks/alert";

<Alert.Root title="Could not upload" intent="danger" variant="outline" />
```

## States

`open` defaults to true for an uncontrolled alert (`defaultOpen`). A closed alert renders nothing. `live` announces the message once when the alert appears, and again if it closes and comes back. `live` defaults to false.

## Controlled

Pass `open` when the parent owns visibility. `onClose` runs first. `preventDefault()` refuses the dismiss. A controlled alert stays open until the parent sets `open` to false.

```tsx
import { useState } from "react";
import { Alert } from "nitro-blocks/alert";

export function ControlledExample() {
  const [open, setOpen] = useState(true);

  return (
    <Alert.Root
      title="Library saved"
      description="Your changes are on this device."
      intent="success"
      open={open}
      onClose={() => setOpen(false)}
    />
  );
}
```

A second dismiss while the alert is already closed is `disabled`.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | required | Heading and accessible name. Required. |
| `description` | `string` | — | Supporting sentence. |
| `intent` | `"default" \| "accent" \| "success" \| "warning" \| "danger"` | `"default"` | Color and default icon. |
| `variant` | `"soft" \| "solid" \| "outline"` | `"soft"` | Fill treatment. |
| `symbol` | `string` | from the intent | SF Symbol name. |
| `live` | `boolean` | `false` | Announces when the alert appears. |
| `open` | `boolean` | — | Controlled visibility. |
| `defaultOpen` | `boolean` | `true` | Initial visibility when `open` is omitted. |
| `closeLabel` | `string` | `"Dismiss"` | Accessible name of the close control. |
| `action` | `ReactNode` | — | Optional action, placed under the copy. |
| `onClose` | `(details: ActionDetails) => void` | — | Shows the close control. May call `preventDefault()`. |
| `onAnnounce` | `(message: string) => void` | — | Replaces the platform announcement. |
| `children` | `ReactNode` | Default anatomy | Supply a custom arrangement of parts. |
| `styles` | `AlertProps["styles"]` | — | Per-part style resolvers. |
| `api` | `Controller<AlertActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |

### Message

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `ReactNode` | — | Parts grouped into one `alert` element. |

### Indicator, Action

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `AlertPart` | `"icon"` or `"action"` | Overrides the style slot resolved from `styles`. |
| `children` | `ReactNode` | The intent icon or the root `action` | Replaces the icon or the action content. `Action` renders nothing without content. |

### Title, Description

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `AlertPart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `string` | From root props | Optional text override. `Description` renders nothing without text. |

### CloseButton

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `AlertPart` | `"close"` | Overrides the style slot resolved from `styles`. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `dismiss` | `(source?: ActionSource) => ChangeStatus` | `accepted` and closed, `requested` while controlled, `refused` after `preventDefault`, or `disabled` when already closed. |
| `getState` | `() => AlertState` | `open`, `live`, and `intent`. |

An accepted dismissal from a touch on `CloseButton` plays a light impact. For a controlled alert, the impact follows the owner's commit to `open={false}`.

## Styles

`AlertState` contains `open: boolean`, `live: boolean`, `intent: AlertIntent`.

The resolver receives `tokens`, `variant`, `size` (`"md"`), and `state`.

```tsx
import { Alert } from "nitro-blocks/alert";

<Alert.Root
  title="Library saved"
  intent="success"
  styles={{
    title: ({ tokens }) => ({ text: { color: tokens.colors.foreground } }),
  }}
/>
```

Custom parts inside `Alert.Root` resolve their styles with `useAlertPart(props, "title")`.

## Accessibility

`Message` is role `alert`, named by `title`, with `description` as the value. Its visual content is hidden from TalkBack so the message is read once. Place the close button and any actions outside `Message` so they remain separately accessible. The close button uses `closeLabel` and has a 44 point target. When `live` is true, the title and description are announced once on appearance.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `dismiss` | none | Available on an open alert with `onClose`. For a controlled alert, the handler must set `open` to `false` to accept the dismissal. |

An open alert without `onClose` is read-only for agents. When composing custom children for a dismissible alert, include `Alert.CloseButton` outside `Alert.Message`.

Role `alert`. The name is the title and the text is the description.

## Platform notes

iOS uses SF Symbols for the indicator and close button. Android uses text glyphs.
