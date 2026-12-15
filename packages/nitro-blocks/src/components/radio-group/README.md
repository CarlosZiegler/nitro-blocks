# RadioGroup

Selects exactly one visible option from a short list of mutually exclusive choices. Use `RadioGroup` when all options should stay visible at once; use `Select` for longer lists or `SegmentedControl` for 2–4 compact view modes.

## Anatomy

```tsx
import { RadioGroup } from "nitro-blocks/radio-group";

<RadioGroup.Root label="Delivery" defaultValue="daily">
  <RadioGroup.Label />
  <RadioGroup.Item value="instant" label="Instant" />
  <RadioGroup.Item value="daily" label="Daily digest">
    <RadioGroup.Indicator />
    <RadioGroup.ItemLabel />
  </RadioGroup.Item>
  <RadioGroup.Hint>Choose how often updates arrive.</RadioGroup.Hint>
</RadioGroup.Root>
```

| Part | Description |
| --- | --- |
| `RadioGroup.Root` | Manages single-selection state, controller attachment, agent registration, and native group host. |
| `RadioGroup.Label` | Group heading caption (hidden from duplicate screen-reader focus). |
| `RadioGroup.Item` | Declares one radio option (`value`, `label`, optional `disabled`) rendered by the native host. |
| `RadioGroup.Indicator` | Style slot controlling the radio circle tint. |
| `RadioGroup.ItemLabel` | Style slot or text override for an item's visible title. |
| `RadioGroup.Hint` | Helper text attached to the group and forwarded as the native accessibility hint. |

## Usage

```tsx
import { RadioGroup } from "nitro-blocks/radio-group";

export function RadioGroupExample() {
  return (
    <RadioGroup.Root label="Delivery" defaultValue="daily">
      <RadioGroup.Item value="instant" label="Instant" />
      <RadioGroup.Item value="daily" label="Daily digest" />
      <RadioGroup.Item value="weekly" label="Weekly summary" />
    </RadioGroup.Root>
  );
}
```

## Variants and sizes

`variant` switches between `"stacked"` (default vertical list) and `"inline"` (horizontal row). `size` supports `"sm"`, `"md"` (default), and `"lg"`, scaling typography and minimum row height while preserving at least a 44 pt tap target.

```tsx
import { RadioGroup } from "nitro-blocks/radio-group";

<RadioGroup.Root label="Alignment" variant="inline" size="sm" defaultValue="left">
  <RadioGroup.Item value="left" label="Left" />
  <RadioGroup.Item value="center" label="Center" />
  <RadioGroup.Item value="right" label="Right" />
</RadioGroup.Root>
```

## States

Disable the whole group with `disabled` on `RadioGroup.Root`, or disable individual options with `disabled` on `RadioGroup.Item`. Disabled items cannot be selected by touch, controller, or agent.

```tsx
import { RadioGroup } from "nitro-blocks/radio-group";

<RadioGroup.Root label="Billing" defaultValue="monthly">
  <RadioGroup.Item value="monthly" label="Monthly" />
  <RadioGroup.Item value="annual" label="Annual" disabled />
</RadioGroup.Root>
```

## Controlled

Provide `value` and `onValueChange` to control the selected key. If the controlled value is removed from `options`, the group displays the first enabled fallback and requests that key on interaction until the owner accepts.

```tsx
import { useState } from "react";
import { RadioGroup } from "nitro-blocks/radio-group";

export function ControlledExample() {
  const [plan, setPlan] = useState("pro");

  return (
    <RadioGroup.Root label="Plan" value={plan} onValueChange={setPlan}>
      <RadioGroup.Item value="starter" label="Starter" />
      <RadioGroup.Item value="pro" label="Pro" />
    </RadioGroup.Root>
  );
}
```

## Props

### `RadioGroup.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Required visible and accessible group name. |
| `hint` | `string` | — | Optional group helper text and accessibility hint. |
| `options` | `readonly RadioGroupItemProps[]` | Derived from `Item` children | Declarative option array alternative to `RadioGroup.Item` children. |
| `value` | `string` | — | Controlled selected option key. |
| `defaultValue` | `string` | First enabled option | Initial uncontrolled selected key. |
| `onValueChange` | `(value: string, details: ActionDetails) => void` | — | Called before selection changes. |
| `variant` | `"stacked" \| "inline"` | `"stacked"` | Vertical or horizontal layout of radio rows. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Row height and text size scale. |
| `disabled` | `boolean` | `false` | Disables all options in the group. |
| `styles` | `PartStyles<RadioGroupPart, RadioGroupVariant, RadioGroupSize, RadioGroupState>` | — | Per-part style overrides. |
| `api` | `Controller<RadioGroupActions>` | — | Imperative controller created with `radioGroupPrimitive.createApi()`. |
| `agentId` | `string` | — | Stable agent identity when rendered in recyclable rows. |
| `layout` | `SharedViewProps["layout"]` | — | Additional layout props merged onto the root container. |
| `children` | `ReactNode` | Default `<Label />` + host + `<Hint />` | `Item`, `Label`, `Hint`, or custom sibling content. |

### `RadioGroup.Item`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `string` | — | Unique option key. |
| `label` | `string` | — | Visible and accessible option title. |
| `disabled` | `boolean` | `false` | Disables this individual option. |
| `part` | `RadioGroupPart` | `"item"` | Overrides the style slot for this option row. |
| `children` | `ReactNode` | — | Optional `RadioGroup.Indicator` and `RadioGroup.ItemLabel` slot overrides. |

### `RadioGroup.Label`, `RadioGroup.Hint`, `RadioGroup.ItemLabel`, `RadioGroup.Indicator`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `RadioGroupPart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `string` | From root or item props | Optional text override on `Label`, `Hint` and `ItemLabel`. `Hint` text is also the spoken group hint; `ItemLabel` text replaces the item's visible and spoken title. `Indicator` takes no children. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `select` | `(key: string, source?: ActionSource) => ChangeStatus` | Selects `key`, returning `"disabled"` for disabled options or `"unavailable"` for unknown keys. |

## Styles

Style resolvers receive `{ tokens, variant, size, state }` where `state` is `{ disabled: boolean; value: string | undefined }`. Item paint properties (`background`, `borderColor`, `borderWidth`, `cornerRadius`, `opacity`) are forwarded directly to the native option rows.

```tsx
import { RadioGroup } from "nitro-blocks/radio-group";

<RadioGroup.Root
  label="Notification frequency"
  styles={{
    indicator: ({ tokens }) => ({ text: { color: tokens.colors.success } }),
    item: ({ tokens }) => ({
      style: { background: tokens.colors.surface, cornerRadius: tokens.radius.md },
    }),
  }}
>
  <RadioGroup.Item value="weekly" label="Weekly" />
  <RadioGroup.Item value="monthly" label="Monthly" />
</RadioGroup.Root>
```

Custom parts inside `RadioGroup.Root` resolve their styles with `useRadioGroupPart(props, "label")`.

## Accessibility

The native host exposes `accessibilityContainerType = .semanticGroup` on iOS (`contentDescription` on Android's `RadioGroup`) with `accessibilityLabel` set to `label`. Each radio button announces its title, `.selected` / `.notEnabled` traits, and group `hint`. Touch selection plays `selectionChanged()` haptics; agent and API actions never vibrate.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `select` | `string` (option key) | Selects an enabled option key from the exported `options` list and settles controlled updates. |
