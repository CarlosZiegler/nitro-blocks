# Keypad

Keypad provides decimal and integer entry with native keys.

## Usage

```tsx
import { Keypad } from "nitro-blocks/keypad";

export function Example() {
  return <Keypad.Root label="Amount keypad" locale="de-DE" decimal onKeyPress={() => {}} />;
}
```

## Variants and sizes

The example app shows the component with Slate tokens.

## Anatomy

| Part | Description |
| --- | --- |
| `Keypad.Root` | Renders the default anatomy. |

## Props

### `Keypad.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Localized accessible name. |
| `locale` | `string` | `en` | BCP 47 locale. |
| `labels` | `Partial` | — | Overrides for localized labels. |
| `disabled` | `boolean` | `false` | Disables interaction. |
| `decimal` | `boolean` | `false` | Shows the locale’s decimal separator. |
| `biometric` | `boolean` | `false` | Shows a biometric key for user activation. |
| `haptics` | `boolean` | `true` | Enables feedback on accepted touches. |
| `onKeyPress` | `function` | — | Receives a key, source and press or repeat reason. |
| `layout` | `LayoutStyleProps` | — | Root layout. |
| `styles` | `KeypadStyles` | — | Style resolvers keyed by part. |
| `api` | `Controller` | — | Controller created by the primitive. |
| `agentId` | `string` | — | Stable agent identity. |

## Controller API

```ts
import { keypadPrimitive } from "nitro-blocks/keypad";

const api = keypadPrimitive.createApi();
```

| Action | Signature | Result |
| --- | --- | --- |
| `press` | `press(key, source?)` | Action status. |

## Styles

Override named parts with style resolvers.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `press` | `KeypadKey` | Digits, decimal and deletion are available according to the keypad configuration. |

## Accessibility

Every key is a native button with a localized spoken name.

## Platform notes

Both platforms use native drawing, input or presentation where required.
