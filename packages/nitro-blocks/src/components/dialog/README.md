# Dialog

Dialog presents a system alert or a focused panel over the current screen. Use ActionSheet for related commands or Sheet for a task that needs more room.

## Installation

See the [installation guide](https://nitroui.zietec.dev/docs/installation/) to add the kit to your app.

## Usage

```tsx
import { Dialog } from "nitro-blocks/dialog";

export function DialogExample() {
  return <Dialog.Root label="Show alert" title="Draft saved" cancelLabel="Close" />;
}
```

## Anatomy

```tsx
import { Dialog } from "nitro-blocks/dialog";

<Dialog.Root label="Review draft" title="Ready to save?" cancelLabel="Close" variant="custom">
  <Dialog.Trigger />
  <Dialog.Content>
    <Dialog.Title />
    <Dialog.Description>Your draft will stay private.</Dialog.Description>
    <Dialog.Cancel />
  </Dialog.Content>
</Dialog.Root>;
```

| Part | Description |
| --- | --- |
| Root | Owns open state and actions. |
| Trigger | Named button opening the dialog. |
| Content | Mounts the native alert or a scrollable custom panel. |
| Title | Accessible custom panel heading. |
| Description | Supporting text. |
| Action | A button linked to a Root action by ID. |
| Cancel | A dismiss button for the custom panel. |

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| label | string | required | Trigger name. |
| title | string | required | Dialog heading. |
| description | string | — | Body text. |
| cancelLabel | string | required | Localized dismiss label. |
| actions | `readonly DialogAction[]` | [] | Action IDs, labels, callbacks and optional disabled, destructive and confirm settings. |
| variant | DialogVariant | alert | Presentation style. |
| size | DialogSize | resolved by variant | Size passed to style resolvers. |
| value / defaultValue | boolean | false | Controlled or initial visibility. |
| onValueChange | `(value: boolean, details: OverlayChangeDetails) => void` | — | Visibility request with `source` and, when known, `reason`: `trigger`, `action`, `cancel`, `overlay` or `escape`. |
| overlay | `"dim" \| "blur" \| "none"` | dim | Overlay behind a custom dialog. |
| overlayOpacity | number | `backdrop` alpha, 0 for blur | Opacity of the dim, or of the tint over a blur, from 0 to 1. |
| overlayBlur | `OverlayBlur` | `{ material: "thin", intensity: 1 }` | Blur material (`ultraThin`, `thin`, `regular` or `thick`) and intensity from 0 to 1. |
| dismissOnOverlayPress | boolean | false | A tap on the overlay closes a custom dialog. |
| disabled | boolean | false | Gates opening and choice activation. |
| styles | `DialogStyles` | — | Part style resolvers. |
| api | `Controller<DialogActions>` | — | Controller binding. |
| agentId | string | — | Stable agent identity. |
| children | ReactNode | Trigger and Content | Custom anatomy. |

### Trigger, Title, Description, Cancel

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | DialogPart | component part | Style part to resolve. |
| children | string | matching Root text | Override visible title, label or description. |

### Content

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | DialogPart | content | Style part to resolve. |
| children | ReactNode | default content | Hosted body for the custom variant. |

### Action

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| id | string | required | Selects a Root action. |
| part | DialogPart | action | Style part to resolve. |
| children | string | action label | Override button label. |

## Variants and sizes

`alert` and `confirm` use the system presentation. `custom` hosts React content in a bounded panel. The style resolver defaults to `system` size for alerts and `bounded` for custom content.

## States

Set `disabled` to prevent opening and dispatch. Individual actions can be disabled or destructive. An action can decline using `details.preventDefault()`.

## Controlled

```tsx
import { useState } from "react";
import { Dialog } from "nitro-blocks/dialog";

export function DraftDialog() {
  const [open, setOpen] = useState(false);
  return <Dialog.Root label="Show alert" title="Draft saved" cancelLabel="Close" value={open} onValueChange={setOpen} />;
}
```

Use `defaultValue` for initial uncontrolled visibility. Call `details.preventDefault()` to decline an open or cancel request.

## Liquid Glass

System alerts use the appearance provided by UIKit. The custom dialog uses the opaque `overlay` palette for body content, with a Liquid Glass trigger and dismiss control.

## Styles

```tsx
import { Dialog } from "nitro-blocks/dialog";

<Dialog.Root label="Review draft" title="Ready to save?" cancelLabel="Close" variant="custom"
  styles={{ content: ({ tokens }) => ({ style: { cornerRadius: tokens.radius.sheet } }) }} />;
```

Resolvers receive the tokens, variant, size, and `open` and `disabled` fields. UIKit controls internal alert layout.

Custom parts inside `Dialog.Root` resolve their styles with `useDialogPart(props, "title")`.

### Overlay

The `custom` variant draws its own overlay behind the panel. The overlay stays in place and fades in step with the panel on the same spring, and a close that interrupts the entrance reverses from where it is. With Reduce Motion, both crossfade. `alert` and `confirm` keep the system overlay.

```tsx
import { Dialog } from "nitro-blocks/dialog";

export function DraftPreview() {
  return (
    <Dialog.Root label="Review draft" title="Ready to save?" cancelLabel="Close" variant="custom"
      overlay="blur" overlayBlur={{ material: "thin", intensity: 0.8 }} dismissOnOverlayPress />
  );
}
```

`overlay` is `dim` (the theme's `backdrop` color, the default), `blur` or `none`. `overlayOpacity` sets the opacity of the dim, or of a tint over the blur. With `dismissOnOverlayPress`, a tap on the overlay closes the dialog and `onValueChange` reports `reason: "overlay"`.

## Controller API

```tsx
import { useState } from "react";
import { Dialog, dialogPrimitive } from "nitro-blocks/dialog";

export function DraftDialog() {
  const [api] = useState(dialogPrimitive.createApi);
  return <Dialog.Root label="Show alert" title="Draft saved" cancelLabel="Close" api={api} />;
}
```

| Action | Signature | Result |
| --- | --- | --- |
| open | `(source?: ActionSource, reason?: OverlayChangeReason) => ChangeStatus` | Requests presentation. |
| cancel | `(source?: ActionSource, reason?: OverlayChangeReason) => ChangeStatus` | Requests dismissal. |
| press | `(id: string, source?: ActionSource) => ActionStatus` | Runs a configured choice while the dialog is open and requests dismissal after acceptance. Returns `unavailable` when the dialog is closed. |

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| open | None | Opens from the trigger. |
| press | Action ID string | Dispatches from the foreground dialog. `confirm` gates protected choices. |
| cancel | None | Dismisses the foreground dialog. |

## Accessibility

The trigger and custom choices are named buttons, and the custom title is a heading. Focus moves into the presentation and returns on close. Platform dismissal supports the accessibility escape action. The overlay is hidden from VoiceOver and TalkBack and never takes focus. Escape, the escape gesture and Android back still close the dialog, with `reason: "escape"`.

## Platform notes

System alerts follow the platform. Custom dialogs present your React content on both platforms. On Android 12 and later, blur depends on device support for cross-window blur, with a dim fallback.

## Related

- [`ActionSheet`](../action-sheet/README.md)
- [`Sheet`](../sheet/README.md)
- [`Popover`](../popover/README.md)
