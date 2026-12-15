# SummaryList

SummaryList presents receipt details, discounts, totals and expandable groups.

## Usage

```tsx
import { SummaryList } from "nitro-blocks/summary-list";

export function Example() {
  return <SummaryList.Root label="Receipt" items={[
    { id: "amount", label: "Amount", value: { currency: "USD", minorUnits: 12500 } },
    { id: "total", label: "Total", value: "$125.00", kind: "total" },
  ]} />;
}
```

## Variants and sizes

The example app shows the component with Slate tokens.

## Anatomy

| Part | Description |
| --- | --- |
| `SummaryList.Root` | Renders the default anatomy. |

## Props

### `SummaryList.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Localized accessible name. |
| `locale` | `string` | `en` | BCP 47 locale. |
| `value` | `Value` | — | Controlled value. |
| `defaultValue` | `Value` | — | Initial uncontrolled value. |
| `onValueChange` | `function` | — | Receives the requested value and event details. |
| `disabled` | `boolean` | `false` | Disables interaction. |
| `items` | `SummaryListItem[]` | — | Receipt rows and groups. |
| `copyLabel, copiedLabel` | `string` | — | Labels for the clipboard action and outcome. |
| `onCopy` | `function` | — | Reports the row ID and interaction method after a copy. |
| `expandedLabel, collapsedLabel` | `string` | — | Spoken group state labels. |
| `layout` | `LayoutStyleProps` | — | Root layout. |
| `styles` | `SummaryListStyles` | — | Style resolvers keyed by part. |
| `api` | `Controller` | — | Controller created by the primitive. |
| `agentId` | `string` | — | Stable agent identity. |

## Controller API

```ts
import { summaryListPrimitive } from "nitro-blocks/summary-list";

const api = summaryListPrimitive.createApi();
```

| Action | Signature | Result |
| --- | --- | --- |
| `toggle` | `toggle(groupId, source?)` | Action status. |

## Styles

Override named parts with style resolvers.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `toggle` | `string` | Expands or collapses a named group. |

## Accessibility

Each row is one accessibility element. Copy and information are available as row actions.

## Platform notes

Both platforms use native drawing, input or presentation where required.

On iOS, copied values stay on the device and expire after one minute. Android marks the clip as sensitive on Android 13 and later.
