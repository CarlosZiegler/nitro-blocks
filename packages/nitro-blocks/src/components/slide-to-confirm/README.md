# SlideToConfirm

SlideToConfirm commits an action after a deliberate slide or accessible activation.

## Usage

```tsx
import { SlideToConfirm } from "nitro-blocks/slide-to-confirm";

export function Example() {
  return <SlideToConfirm.Root label="Slide to send" hint="Double-tap to send"
    pendingLabel="Sending" successLabel="Sent" errorLabel="Try again" onConfirm={() => true} />;
}
```

## Variants and sizes

The example app shows the component with Slate tokens.

## Anatomy

| Part | Description |
| --- | --- |
| `SlideToConfirm.Root` | Renders the default anatomy. |

## Props

### `SlideToConfirm.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Localized accessible name. |
| `disabled` | `boolean` | `false` | Disables interaction. |
| `hint` | `string` | — | Localized accessibility hint. |
| `pendingLabel, successLabel, errorLabel` | `string` | — | Localized labels for the action’s status. |
| `threshold` | `number` | `0.85` | Required slide distance as a fraction. |
| `onConfirm` | `function` | — | Returns the result or a promise for the action. |
| `confirm` | `Confirmation` | — | Optional human approval prompt for agent activation. |
| `layout` | `LayoutStyleProps` | — | Root layout. |
| `styles` | `SlideToConfirmStyles` | — | Style resolvers keyed by part. |
| `api` | `Controller` | — | Controller created by the primitive. |
| `agentId` | `string` | — | Stable agent identity. |

## Controller API

```ts
import { slideToConfirmPrimitive } from "nitro-blocks/slide-to-confirm";

const api = slideToConfirmPrimitive.createApi();
```

| Action | Signature | Result |
| --- | --- | --- |
| `confirm` | `confirm(source?)` | Action status. |
| `reset` | `reset()` | Action status. |

## Styles

Override named parts with style resolvers.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `confirm` | — | Requires the app’s human approval prompt when initiated by an agent. |

## Accessibility

VoiceOver and TalkBack can activate the button with a double-tap. The result is announced.

## Platform notes

Both platforms use native drawing, input or presentation where required.
