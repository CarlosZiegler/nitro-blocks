# AmountField

AmountField edits currency in integer minor units with a locale-aware display and quick amounts.

## Usage

```tsx
import { AmountField } from "nitro-blocks/amount-field";

export function Example() {
  return <AmountField.Root label="Transfer amount" currency="USD" defaultValue={12500}
    limit={25000} quickAmounts={[2500, 5000, 10000]} />;
}
```

## Variants and sizes

The example app shows the component with Slate tokens.

## Anatomy

| Part | Description |
| --- | --- |
| `AmountField.Root` | Renders the default anatomy. |

## Props

### `AmountField.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Localized accessible name. |
| `locale` | `string` | `en` | BCP 47 locale. |
| `value` | `Value` | — | Controlled value. |
| `defaultValue` | `Value` | — | Initial uncontrolled value. |
| `onValueChange` | `function` | — | Receives the requested value and event details. |
| `disabled` | `boolean` | `false` | Disables interaction. |
| `quickAmounts` | `number[]` | — | Preset values in minor units. |
| `currency` | `string` | — | ISO 4217 currency code. |
| `limit` | `number` | — | Shows danger feedback above this minor-unit value. |
| `max` | `number` | — | Rejects edits above this minor-unit value. |
| `maxDigits` | `number` | — | Caps the number of digits before the decimal separator. |
| `overLimitLabel` | `string` | — | Overrides the limit message. |
| `keypadLabel` | `string` | — | Overrides the keypad name. |
| `keypadLabels` | `Partial<KeypadLabels>` | — | Overrides spoken key labels. |
| `showKeypad` | `boolean` | `true` | Shows the numeric keypad. |
| `layout` | `LayoutStyleProps` | — | Root layout. |
| `styles` | `AmountFieldStyles` | — | Style resolvers keyed by part. |
| `api` | `Controller` | — | Controller created by the primitive. |
| `agentId` | `string` | — | Stable agent identity. |

## Controller API

```ts
import { amountFieldPrimitive } from "nitro-blocks/amount-field";

const api = amountFieldPrimitive.createApi();
```

| Action | Signature | Result |
| --- | --- | --- |
| `press` | `press(key, source?)` | Action status. |
| `setValue` | `setValue(minorUnits, source?)` | Action status. |

## Styles

Override named parts with style resolvers.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `setValue` | `number` | Requests a nonnegative safe integer in minor units. |

## Accessibility

The whole amount and limit message are available to screen readers.

## Platform notes

Use `formatMoney` for display and `currencyFractionDigits` to read the fixed ISO 4217 decimal scale. Unknown codes and codes with no ISO minor unit use a scale of two. The built-in fallback supports English, German, French and Brazilian Portuguese.
