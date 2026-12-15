# ExchangePair

ExchangePair shows the two sides of an app-provided currency quote and lets the user reverse it.

## Usage

```tsx
import { ExchangePair } from "nitro-blocks/exchange-pair";

export function Example() {
  return <ExchangePair.Root from={{ currency: "USD", minorUnits: 20000 }}
    to={{ currency: "EUR", minorUnits: 17240 }} fromLabel="From" toLabel="To"
    swapLabel="Swap currencies" rate="1 USD = 0.862 EUR" reverseRate="1 EUR = 1.160 USD" />;
}
```

## Variants and sizes

The example app shows the component with Slate tokens.

## Anatomy

| Part | Description |
| --- | --- |
| `ExchangePair.Root` | Renders the default anatomy. |

## Props

### `ExchangePair.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `locale` | `string` | `en` | BCP 47 locale. |
| `disabled` | `boolean` | `false` | Disables interaction. |
| `value` | `Value` | — | Controlled value. |
| `defaultValue` | `Value` | — | Initial uncontrolled value. |
| `onValueChange` | `function` | — | Receives the requested value and event details. |
| `from, to` | `Money` | — | Values in the original quote direction. |
| `rate, reverseRate` | `string` | — | Formatted rates for both directions. |
| `fromLabel, toLabel, swapLabel` | `string` | — | Localized card and swap names. |
| `direction` | `"inline" \| "block"` | `"inline"` | Arrangement of the two quote cards. |
| `layout` | `LayoutStyleProps` | — | Root layout. |
| `styles` | `ExchangePairStyles` | — | Style resolvers keyed by part. |
| `api` | `Controller` | — | Controller created by the primitive. |
| `agentId` | `string` | — | Stable agent identity. |

## Controller API

```ts
import { exchangePairPrimitive } from "nitro-blocks/exchange-pair";

const api = exchangePairPrimitive.createApi();
```

| Action | Signature | Result |
| --- | --- | --- |
| `swap` | `swap(source?)` | Action status. |

## Styles

Override named parts with style resolvers.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `swap` | — | Reverses the quote after the controlled owner accepts the change. |

## Accessibility

The swap button has a localized name. Each card identifies its direction and amount.

## Platform notes

Both platforms use native drawing, input or presentation where required.
