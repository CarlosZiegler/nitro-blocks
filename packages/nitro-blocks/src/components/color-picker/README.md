# ColorPicker

Picks a color as a normalized hex string (`#RRGGBB` or `#RRGGBBAA` when `supportsAlpha` is enabled). On iOS 14+ it pairs a native `UIColorWell` (which opens the system color picker sheet) with a composed `ColorPicker.Swatches` preset grid. On Android it renders the preset `ColorPicker.Swatches` grid only. Use `ColorPicker` for theme accents, label colors, or drawing tools.

## Anatomy

```tsx
import { ColorPicker } from "nitro-blocks/color-picker";

<ColorPicker.Root
  label="Accent color"
  defaultValue="#007F73"
  swatches={[
    { value: "#007F73", label: "Ocean" },
    { value: "#15803D", label: "Forest" },
    { value: "#2563EB", label: "Cobalt" },
  ]}
>
  <ColorPicker.Label />
  <ColorPicker.Hint />
  <ColorPicker.Value />
  <ColorPicker.Well />
  <ColorPicker.Swatches />
</ColorPicker.Root>
```

| Part | Description |
| --- | --- |
| `ColorPicker.Root` | Manages normalized hex state, controller attachment, agent registration, and container layout. |
| `ColorPicker.Label` | Visible label (hidden from duplicate screen-reader focus). |
| `ColorPicker.Hint` | Optional helper text. Screen readers hear it as the hint of the iOS well or of the Android swatch group. |
| `ColorPicker.Value` | Displays the current uppercase hex string (`#RRGGBB` or `#RRGGBBAA`). |
| `ColorPicker.Well` | Native iOS `UIColorWell` button opening the system color picker (returns `null` on Android). |
| `ColorPicker.Swatches` | Composed wrapping grid of preset color discs, each with a selected focus ring and `role="radio"`. |

## Usage

```tsx
import { ColorPicker } from "nitro-blocks/color-picker";

const swatches = [
  { value: "#007F73", label: "Ocean" },
  { value: "#15803D", label: "Forest" },
  { value: "#2563EB", label: "Cobalt" },
];

export function ColorPickerExample() {
  return <ColorPicker.Root label="Badge color" defaultValue="#007F73" swatches={swatches} />;
}
```

## Variants and sizes

`variant` selects `"default"` (transparent container) or `"outlined"` (card surface with border). `size` supports `"sm"`, `"md"` (default), and `"lg"`, scaling the swatch circle diameters while keeping every swatch touch target at least 44 pt. Pass `supportsAlpha` to allow `#RRGGBBAA` hex values with transparency in both `UIColorWell` and swatches.

```tsx
import { ColorPicker } from "nitro-blocks/color-picker";

<ColorPicker.Root label="Highlight" variant="outlined" size="sm" supportsAlpha defaultValue="#007F7380" />
```

## States

Pass `disabled` on `ColorPicker.Root` to lock both the native color well and all swatches, or `disabled: true` on an individual swatch entry to keep that preset unselectable.

```tsx
import { ColorPicker } from "nitro-blocks/color-picker";

<ColorPicker.Root
  label="Locked palette"
  defaultValue="#007F73"
  disabled
  swatches={[{ value: "#007F73", label: "Ocean" }]}
/>
```

## Controlled

Provide `value` and `onValueChange` to control the selected hex string. Invalid hex inputs are refused; calling `details.preventDefault()` declines a change and reconciles the native `UIColorWell` back to the committed color. To apply the picker's rules to your own state, `normalizeHexColor(input, supportsAlpha)` returns the uppercase `#RRGGBB` or `#RRGGBBAA` form (or `undefined`), `isValidHexColor(input)` checks a value, and `sameHexColor(a, b, supportsAlpha?)` compares two colors.

```tsx
import { useState } from "react";
import { ColorPicker } from "nitro-blocks/color-picker";

export function ControlledExample() {
  const [color, setColor] = useState("#007F73");

  return (
    <ColorPicker.Root label="Theme accent" value={color} onValueChange={setColor} />
  );
}
```

## Props

### `ColorPicker.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Required visible and accessible name. |
| `title` | `string` | `label` | Title shown in the iOS system color picker sheet. |
| `hint` | `string` | — | Optional helper text and accessibility hint. |
| `swatches` | `readonly ColorSwatch[]` | `[]` | Named preset swatches (`{ value, label, disabled? }`). |
| `supportsAlpha` | `boolean` | `false` | Enables `#RRGGBBAA` alpha selection in the picker and normalization. |
| `value` | `string` | — | Controlled hex color (`#RRGGBB` or `#RRGGBBAA`). |
| `defaultValue` | `string` | First enabled swatch or `"#0054C6"` | Initial uncontrolled hex color. |
| `onValueChange` | `(hex: string, details: ActionDetails) => void` | — | Called before the color changes. |
| `variant` | `"default" \| "outlined"` | `"default"` | Container styling. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Swatch disc and target sizing. |
| `disabled` | `boolean` | `false` | Disables the well and all swatches. |
| `styles` | `PartStyles<ColorPickerPart, ColorPickerVariant, ColorPickerSize, ColorPickerState>` | — | Per-part style overrides. |
| `api` | `Controller<ColorPickerActions>` | — | Imperative controller created with `colorPickerPrimitive.createApi()`. |
| `agentId` | `string` | — | Stable agent identity when rendered in recyclable rows. |
| `layout` | `SharedViewProps["layout"]` | — | Additional layout props merged onto the root container. |
| `children` | `ReactNode` | Default header + well + swatches | Custom part composition. |

### `ColorPicker.Swatches`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `swatches` | `readonly ColorSwatch[]` | Root `swatches` | Optional per-part swatch override. |
| `part` | `ColorPickerPart` | `"swatches"` | Overrides the style slot resolved from `styles`. |

### `ColorPicker.Label`, `ColorPicker.Hint`, `ColorPicker.Value`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `ColorPickerPart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `string` | From root props or the current value | Optional text override. |

### `ColorPicker.Well`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `ColorPickerPart` | `"well"` | Overrides the style slot resolved from `styles`. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `setColor` | `(hex: string, source?: ActionSource) => ChangeStatus` | Normalizes and applies a valid hex color. Returns `"refused"` for an invalid hex string and `"disabled"` when the picker or the matching swatch is disabled. |

## Styles

Style resolvers receive `{ tokens, variant, size, state }` where `state` is `{ disabled: boolean; value: string; supportsAlpha: boolean }`.

```tsx
import { ColorPicker } from "nitro-blocks/color-picker";

<ColorPicker.Root
  label="Accent"
  styles={{
    value: ({ tokens }) => ({ text: { color: tokens.colors.foreground, fontWeight: "semibold" } }),
  }}
/>
```

Custom parts inside `ColorPicker.Root` resolve their styles with `useColorPickerPart(props, "label")`.

## Accessibility

`ColorPicker.Well` hosts iOS `UIColorWell` with `accessibilityLabel`, `accessibilityHint`, and sheet `title`. The `Label`, `Hint` and `Value` texts are hidden from screen readers because the well and the swatch group already carry the name, hint and value. `ColorPicker.Swatches` wraps its grid in `Semantics role="group"` and exposes each swatch as a named `role="radio"` option with `label`, hex `value`, `selected`, and `disabled` states. Touch selection triggers `selectionChanged()` haptics; agent and API actions never vibrate.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `setColor` | `string` (hex `#RGB`, `#RGBA`, `#RRGGBB`, or `#RRGGBBAA`; the `#` is optional) | Sets a normalized hex color and settles controlled updates. Without `supportsAlpha`, the alpha channel is dropped. Exported `options` list enabled swatches. |

## Platform notes

iOS offers the system color well and swatches. Android offers swatches only.
