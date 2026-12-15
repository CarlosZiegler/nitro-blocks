# Switch

A persistent on/off setting backed by the native platform switch (`UISwitch` on iOS, `MaterialSwitch` on Android). Use `Switch` when toggling takes effect immediately. Use `Checkbox` for form options submitted later or when a tri-state `"mixed"` value is required.

## Anatomy

```tsx
import { Switch } from "nitro-blocks/switch";

<Switch.Root label="Notifications" hint="Receive project updates">
  <Switch.Label />
  <Switch.Hint />
  <Switch.Control />
</Switch.Root>
```

| Part | Description |
| --- | --- |
| `Switch.Root` | Manages on/off state, controller attachment, agent registration, and row layout. |
| `Switch.Label` | Primary row label (hidden from duplicate screen-reader focus). |
| `Switch.Hint` | Secondary helper text. The switch speaks the Root `hint`, not this text. |
| `Switch.Control` | Native `UISwitch` / `MaterialSwitch` host with at least a 44 pt tap target. |

## Usage

```tsx
import { Switch } from "nitro-blocks/switch";

export function SwitchExample() {
  return <Switch.Root label="Notifications" defaultValue />;
}
```

## Variants and sizes

`variant` selects `"standard"` (default, semantic active track with the platform thumb) or `"tonal"` (pairs the active track with its semantic foreground thumb and a dark-mode contrast-balanced midtone track). `color` supports `"accent"` (default), `"success"`, and `"danger"`. `size` is fixed to `"system"` to match the native platform switch metrics.

```tsx
import { Switch } from "nitro-blocks/switch";

<>
  <Switch.Root label="Accent" color="accent" defaultValue />
  <Switch.Root label="Auto-save" color="success" defaultValue />
  <Switch.Root label="Maintenance lock" color="danger" defaultValue />
  <Switch.Root label="Background sync" variant="tonal" defaultValue />
</>
```

## States

Pass `disabled` to prevent changes and dim the control and captions using `tokens.opacity.disabled`.

```tsx
import { Switch } from "nitro-blocks/switch";

<Switch.Root label="Managed by policy" defaultValue disabled />
```

## Controlled

Provide `value` and `onValueChange` to own the boolean state. Leaving `value` unchanged or calling `details.preventDefault()` reconciles the native switch back to the committed value.

```tsx
import { useState } from "react";
import { Switch } from "nitro-blocks/switch";

export function ControlledExample() {
  const [enabled, setEnabled] = useState(false);

  return (
    <Switch.Root
      label="Offline mode"
      value={enabled}
      onValueChange={(next) => setEnabled(next)}
    />
  );
}
```

## Props

### `Switch.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Required visible and accessible name. |
| `hint` | `string` | — | Optional helper text and accessibility hint. |
| `value` | `boolean` | — | Controlled checked state. |
| `defaultValue` | `boolean` | `false` | Initial uncontrolled checked state. |
| `onValueChange` | `(value: boolean, details: ActionDetails) => void` | — | Called before the switch value changes. |
| `variant` | `"standard" \| "tonal"` | `"standard"` | Track and thumb pairing style. |
| `size` | `"system"` | `"system"` | Fixed system switch size. |
| `color` | `"accent" \| "success" \| "danger"` | `"accent"` | Semantic intent color for the active track. |
| `disabled` | `boolean` | `false` | Disables user, agent, and controller updates. |
| `styles` | `PartStyles<SwitchPart, SwitchVariant, SwitchSize, SwitchState>` | — | Per-part style overrides. |
| `api` | `Controller<SwitchActions>` | — | Imperative controller created with `switchPrimitive.createApi()`. |
| `agentId` | `string` | — | Stable agent identity when rendered in recyclable rows. |
| `layout` | `SharedViewProps["layout"]` | — | Additional layout props merged onto the root container. |
| `children` | `ReactNode` | Default anatomy | Custom part composition. |

### `Switch.Control`, `Switch.Label`, `Switch.Hint`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `SwitchPart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `string` | From root props | Optional visible text override for `Label` or `Hint`. The spoken label and hint always come from the Root props. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `toggle` | `(source?: ActionSource) => ChangeStatus` | Flips the switch between `true` and `false`. |
| `setChecked` | `(checked: boolean, source?: ActionSource) => ChangeStatus` | Sets an explicit boolean state. |

## Styles

Style resolvers receive `{ tokens, variant, size, state }` where `state` is `{ disabled: boolean; checked: boolean; color: SwitchColor }`.

```tsx
import { Switch } from "nitro-blocks/switch";

<Switch.Root
  label="Custom track"
  defaultValue
  styles={{
    control: ({ tokens }) => ({ text: { color: tokens.colors.warning } }),
  }}
/>
```

Custom parts inside `Switch.Root` resolve their styles with `useSwitchPart(props, "label")`.

## Accessibility

`Switch.Control` hosts the native `UISwitch` / `MaterialSwitch` with `accessibilityLabel` and `accessibilityHint` from the Root `label` and `hint`, so VoiceOver and TalkBack announce the switch role, label, on/off value, and hint as a single control. `Switch.Label` always stays hidden from assistive focus. A tap on the label, a hint the switch speaks, or the free space of the default text column toggles the switch once, with one selection haptic; a label without a hint is at least 44 pt (iOS) or 48 dp (Android) tall. `Switch.Hint` is hidden only when the Root `hint` is set; hint text passed only as `children` is not spoken by the switch and stays a separate accessible element. On iOS, `UISwitch` supplies native haptic feedback on touch; agent and API actions never vibrate.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `toggle` | none | Flips the switch and settles controlled updates. |
| `setChecked` | `boolean` | Sets an explicit boolean state. |

## Platform notes

iOS draws its own off-track color. The Android track can be styled in both states.
