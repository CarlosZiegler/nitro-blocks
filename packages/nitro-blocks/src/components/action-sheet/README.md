# ActionSheet

ActionSheet presents actions for the current context. Use Menu for hierarchical commands or Popover for anchored information with a small number of actions.

## Installation

See the [installation guide](https://nitroui.zietec.dev/docs/installation/) to add the kit to your app.

## Usage

```tsx
import { ActionSheet } from "nitro-blocks/action-sheet";

export function ActionSheetExample() {
  return (
    <ActionSheet.Root
      label="Manage draft"
      title="Draft actions"
      actions={[
        { id: "archive", label: "Archive", onPress: () => {} },
        { id: "cancel", label: "Cancel", role: "cancel", onPress: () => {} },
      ]}
    />
  );
}
```

## Anatomy

```tsx
import { ActionSheet } from "nitro-blocks/action-sheet";

<ActionSheet.Root label="Manage draft" title="Draft actions" actions={[]}>
  <ActionSheet.Trigger />
  <ActionSheet.Content />
</ActionSheet.Root>;
```

| Part | Description |
| --- | --- |
| Root | Owns visibility and action dispatch. |
| Trigger | Named button and iPad anchor. |
| Content | Mounts the native presentation. |

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| label | string | required | Trigger name. |
| title | string | required | Presentation name and heading. |
| message | string | — | Supporting text. |
| actions | `readonly ActionSheetAction[]` | required | Choices with unique IDs, names, activation callbacks and optional roles, disabled flags and confirmations. |
| open / defaultOpen | boolean | false | Controlled or initial visibility. |
| onOpenChange | `(open: boolean, details: OverlayChangeDetails) => void` | — | Visibility request with `source` and, when known, `reason`: `trigger`, `action`, `cancel`, `overlay` or `escape`. |
| disabled | boolean | false | Gates opening and choice activation. |
| styles | ActionSheetStyles | — | Part style resolvers. |
| api | `Controller<ActionSheetActions>` | — | Controller binding. |
| agentId | string | — | Stable agent identity. |
| children | ReactNode | default anatomy | Custom composition. Include a Trigger and Content. |

### Trigger

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | ActionSheetPart | trigger | Style part to resolve. |
| children | string | Root label | Override trigger label. |

### Content

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| part | ActionSheetPart | content | Style part for the native host. |

## Variants and sizes

The platform uses its system size and presentation. Each action can be `default`, `destructive` or `cancel`. Supply at most one cancel action. UIKit decides where to place it.

## States

Disable the trigger with `disabled`, or apply it to an individual choice. An action can decline with `details.preventDefault()`. An outside tap can dismiss an anchored sheet on iPad.

## Controlled

```tsx
import { useState } from "react";
import { ActionSheet } from "nitro-blocks/action-sheet";

export function DraftActions() {
  const [open, setOpen] = useState(false);
  return <ActionSheet.Root label="Manage draft" title="Draft actions" actions={[]} open={open} onOpenChange={setOpen} />;
}
```

Use `defaultOpen` for uncontrolled initial visibility.

## Liquid Glass

The kit's material preference controls the trigger. Android presents an opaque list.

## Styles

```tsx
import { ActionSheet } from "nitro-blocks/action-sheet";

<ActionSheet.Root
  label="Manage"
  title="Draft actions"
  actions={[]}
  styles={{ trigger: ({ tokens }) => ({ style: { cornerRadius: tokens.radius.full } }) }}
/>;
```

Resolvers receive tokens, `system` for variant and size, and `open` and `disabled` state fields. The OS owns the action layout.

Custom parts inside `ActionSheet.Root` resolve their styles with `useActionSheetPart(props, "content")`.

## Controller API

```tsx
import { useState } from "react";
import { ActionSheet, actionSheetPrimitive } from "nitro-blocks/action-sheet";

export function DraftActions() {
  const [api] = useState(actionSheetPrimitive.createApi);
  return <ActionSheet.Root api={api} label="More" title="Draft actions" actions={[]} />;
}
```

| Action | Signature | Result |
| --- | --- | --- |
| open | `(source?: ActionSource, reason?: OverlayChangeReason) => ChangeStatus` | Open, request opening or report a blocked request. |
| press | `(id: string, source?: ActionSource) => ActionStatus` | Run a choice while the sheet is open and request dismissal if accepted. Returns `unavailable` when the sheet is closed. |
| cancel | `(source?: ActionSource, reason?: OverlayChangeReason) => ChangeStatus` | Request dismissal without invoking a choice callback. |

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| open | None | Opens from the trigger. |
| press | Action ID string | Runs the specified choice. Supply localized `confirm` text on destructive actions that require approval. |
| cancel | None | Requests dismissal of the foreground presentation. |

## Accessibility

The trigger is a named button. The native presentation supplies title, message, action roles and disabled states. Supply a localized cancel label on a cancel action when the user needs a visible way to dismiss.

## Platform notes

On iPad the action sheet anchors to its trigger. On Android it opens a dialog with action rows.

## Related

- [`Dialog`](../dialog/README.md)
- [`Popover`](../popover/README.md)
- [`Menu`](../menu/README.md)
