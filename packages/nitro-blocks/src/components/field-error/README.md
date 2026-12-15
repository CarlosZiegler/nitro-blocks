# FieldError

FieldError displays a validation message near its field. Use it with a custom field layout, or use the error part on TextField, TextArea or SecureField.

## Usage

```tsx
import { FieldError } from "nitro-blocks/field-error";

export function FieldErrorExample() {
  return <FieldError.Root>Enter a valid address.</FieldError.Root>;
}
```

## States

Empty content hides the alert. A newly appearing or replaced message is announced once when `announce` is enabled.

## Props

### FieldError.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `children` | `string` | — | Localized validation message. |
| `announce` | `boolean` | `true` | Announce each new visible message. |
| `styles` | `PartStyles<FieldErrorPart, FieldErrorVariant, FieldErrorSize, FieldErrorState>` | — | Style resolvers keyed by part. |
| `agentId` | `string` | — | Identity in a reused view. |

## Styles

```tsx
import { FieldError } from "nitro-blocks/field-error";

<FieldError.Root children="Enter a valid address." styles={{ text: ({ state }) => ({ text: { fontWeight: state.visible ? "semibold" : "regular" } }) }} />;
```

Resolvers receive `tokens`, `variant`, `size`, and `state`. State includes `visible`.



`FieldError.Root` draws its `text` part with `useFieldErrorPart(props, "text")`. The root takes only a string child, so there is no place for custom parts.

## Accessibility

The native alert role gives the message a spoken name. When the editor already announces its own validation error, set `announce={false}` on the visible FieldError to avoid a second announcement.
