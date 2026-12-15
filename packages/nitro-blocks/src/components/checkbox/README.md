# Checkbox

An independent on, off, or mixed choice backed by a native platform control. Use `Checkbox` for standalone boolean options, multi-select lists, or parent rows that summarize a partial selection (`"mixed"`). Use `Switch` for immediate on/off settings and `RadioGroup` when choices are mutually exclusive.

## Anatomy

```tsx
import { Checkbox } from "nitro-blocks/checkbox";

<Checkbox.Root label="Include archived" hint="Show completed items">
  <Checkbox.Control>
    <Checkbox.Indicator />
  </Checkbox.Control>
  <Checkbox.Label />
  <Checkbox.Hint />
</Checkbox.Root>
```

| Part | Description |
| --- | --- |
| `Checkbox.Root` | Manages selection state, controller attachment, agent registration, and row layout. |
| `Checkbox.Control` | Native checkbox host (`UIButton` with SF Symbols on iOS; `MaterialCheckBox` on Android). |
| `Checkbox.Indicator` | Style slot controlling the checkbox glyph size and active tint. |
| `Checkbox.Label` | Visible label; tapping it toggles the control while staying hidden from duplicate screen-reader focus. |
| `Checkbox.Hint` | Secondary helper text. The control speaks the Root `hint`, not this text. |

## Usage

```tsx
import { Checkbox } from "nitro-blocks/checkbox";

export function CheckboxExample() {
  return <Checkbox.Root label="Include archived" defaultValue />;
}
```

## Variants and sizes

`variant` selects between `"binary"` (default, refuses `"mixed"` updates) and `"mixed"` (supports tri-state `"mixed"` values). `size` supports `"sm"`, `"md"` (default), and `"lg"`, each preserving at least a 44 pt touch target. `color` accepts semantic intents `"accent"` (default), `"success"`, and `"danger"`.

```tsx
import { Checkbox } from "nitro-blocks/checkbox";

<>
  <Checkbox.Root label="Small" size="sm" defaultValue />
  <Checkbox.Root label="Medium" size="md" defaultValue />
  <Checkbox.Root label="Large" size="lg" defaultValue />

  <Checkbox.Root label="Accent" color="accent" defaultValue />
  <Checkbox.Root label="Approved" color="success" defaultValue />
  <Checkbox.Root label="Delete on exit" color="danger" defaultValue />

  <Checkbox.Root
    label="Select all projects"
    variant="mixed"
    defaultValue="mixed"
    mixedLabel="Partially selected"
  />
</>
```

## States

Pass `disabled` to prevent interaction, dim the control and captions with `tokens.opacity.disabled`, and expose the disabled trait to assistive technology.

```tsx
import { Checkbox } from "nitro-blocks/checkbox";

<Checkbox.Root label="Locked option" defaultValue disabled />
```

## Controlled

Provide `value` and `onValueChange` for controlled state. Calling `details.preventDefault()` declines a change; leaving `value` unchanged reconciles the native control back to the committed value.

```tsx
import { useState } from "react";
import { Checkbox, type CheckboxValue } from "nitro-blocks/checkbox";

export function ControlledExample() {
  const [checked, setChecked] = useState<CheckboxValue>(false);

  return (
    <Checkbox.Root
      label="Email receipts"
      value={checked}
      onValueChange={(next) => setChecked(next)}
    />
  );
}
```

## Props

### `Checkbox.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Required visible and accessible name. |
| `hint` | `string` | — | Optional helper text and accessibility hint. |
| `mixedLabel` | `string` | — | Localized accessibility value announced for `"mixed"` on iOS, and the TalkBack state description for `"mixed"` on Android. |
| `value` | `CheckboxValue` | — | Controlled state (`boolean \| "mixed"`). |
| `defaultValue` | `CheckboxValue` | `false` | Initial uncontrolled state. |
| `onValueChange` | `(value: CheckboxValue, details: ActionDetails) => void` | — | Called when the value is about to change. |
| `variant` | `"binary" \| "mixed"` | `"binary"` | Allows or refuses `"mixed"` updates. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Visual glyph and tap target size. |
| `color` | `"accent" \| "success" \| "danger"` | `"accent"` | Semantic intent color for checked and mixed states. |
| `disabled` | `boolean` | `false` | Disables user, agent, and controller changes. |
| `styles` | `PartStyles<CheckboxPart, CheckboxVariant, CheckboxSize, CheckboxState>` | — | Per-part style overrides. |
| `api` | `Controller<CheckboxActions>` | — | Imperative controller created with `checkboxPrimitive.createApi()`. |
| `agentId` | `string` | — | Stable agent identity when rendered in recyclable rows. |
| `layout` | `SharedViewProps["layout"]` | — | Additional layout props merged onto the root container. |
| `children` | `ReactNode` | Default anatomy | Custom part composition. |

### `Checkbox.Control`, `Checkbox.Indicator`, `Checkbox.Label`, `Checkbox.Hint`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `CheckboxPart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `ReactNode` / `string` | From root props | Optional custom `Checkbox.Indicator` (on `Control`) or visible text override (on `Label`/`Hint`). The spoken label and hint always come from the Root props. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `toggle` | `(source?: ActionSource) => ChangeStatus` | Toggles to `true` from `false`/`"mixed"`, or `false` from `true`. |
| `setChecked` | `(checked: CheckboxValue, source?: ActionSource) => ChangeStatus` | Sets an explicit value; refuses `"mixed"` when `variant="binary"`. |

## Styles

Style resolvers receive `{ tokens, variant, size, state }` where `state` is `{ disabled: boolean; checked: CheckboxValue; color: CheckboxColor }`.

```tsx
import { Checkbox } from "nitro-blocks/checkbox";

<Checkbox.Root
  label="Custom indicator"
  defaultValue
  styles={{
    indicator: ({ tokens }) => ({ text: { color: tokens.colors.success, fontSize: 26 } }),
  }}
/>
```

Custom parts inside `Checkbox.Root` resolve their styles with `useCheckboxPart(props, "label")`.

## Accessibility

`Checkbox.Control` owns the native accessibility element with the `toggleButton` trait on iOS 17+ (or `button` + `selected` on iOS 16), `accessibilityLabel` and `accessibilityHint` from the Root `label` and `hint`, and `"0"` / `"1"` / `mixedLabel` values (`"2"` for `"mixed"` when `mixedLabel` is not set). On Android, `mixedLabel` is the TalkBack state description for `"mixed"`. `Checkbox.Label` always stays hidden from assistive focus. A tap on the label, a hint the control speaks, or the free space of the default text column toggles the checkbox once; a label without a hint is at least 44 pt (iOS) or 48 dp (Android) tall. `Checkbox.Hint` is hidden only when the Root `hint` is set; hint text passed only as `children` is not spoken by the control and stays a separate accessible element. Set the Root `hint` so VoiceOver and TalkBack announce one control per row. Touch toggles trigger `selectionChanged()` haptics; agent and API actions never vibrate.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `toggle` | none | Toggles the checkbox and settles controlled updates. |
| `setChecked` | `boolean \| "mixed"` | Sets an explicit state; binary checkboxes refuse `"mixed"`. |

## Platform notes

Android uses the native Material checkbox, including its mixed state.
