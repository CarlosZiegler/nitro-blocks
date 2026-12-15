# Slider

Adjusts a bounded numeric value along a native track (`UISlider` on iOS, Material `Slider` on Android), emitting `onValueChange` during dragging and `onValueCommit` once when the drag finishes. Use `Slider` for continuous or coarse stepped ranges (volume, brightness, zoom); use `Stepper` for exact discrete counts.

## Anatomy

```tsx
import { Slider } from "nitro-blocks/slider";

<Slider.Root label="Volume" min={0} max={100} step={5} defaultValue={40}>
  <Slider.Label />
  <Slider.Value />
  <Slider.Track>
    <Slider.Thumb />
  </Slider.Track>
</Slider.Root>
```

| Part | Description |
| --- | --- |
| `Slider.Root` | Manages bounded value state, drag/commit lifecycle, controller attachment, and agent registration. |
| `Slider.Label` | Visible label (hidden from duplicate screen-reader focus). |
| `Slider.Value` | Formatted live value readout (hidden from duplicate screen-reader focus). |
| `Slider.Track` | Native slider track host with active/inactive semantic colors and adjustable accessibility actions. |
| `Slider.Thumb` | Style slot controlling the native thumb tint. |

## Usage

```tsx
import { Slider } from "nitro-blocks/slider";

export function SliderExample() {
  return (
    <Slider.Root
      label="Volume"
      defaultValue={40}
      formatValue={(value) => `${Math.round(value)}%`}
    />
  );
}
```

## Variants and sizes

`variant` selects `"continuous"` (keeps intermediate values even if `step` is passed) or `"stepped"` (snaps to `step`, defaulting to `1`). When omitted, `variant` defaults to `"stepped"` if `step` is provided and `"continuous"` otherwise. `size` supports `"sm"`, `"md"` (default), and `"lg"`, each preserving at least a 44 pt touch target height.

```tsx
import { Slider } from "nitro-blocks/slider";

<>
  <Slider.Root label="Brightness" variant="continuous" size="sm" defaultValue={65} />
  <Slider.Root label="Contrast" variant="stepped" step={10} size="lg" defaultValue={50} />
</>
```

## States

Pass `disabled` to lock the native control, suppress change and commit callbacks, and dim captions with `tokens.opacity.disabled`.

```tsx
import { Slider } from "nitro-blocks/slider";

<Slider.Root label="Locked gain" defaultValue={30} disabled />
```

## Controlled

Provide `value` and `onValueChange` to control the slider. During a drag, each distinct snapped value is dispatched synchronously. A completed drag captures its final value at release. `onValueCommit` fires once when that interaction changes the value, after the owner accepts the final value in controlled mode.

```tsx
import { useState } from "react";
import { Slider } from "nitro-blocks/slider";

export function ControlledExample() {
  const [volume, setVolume] = useState(40);
  const [committed, setCommitted] = useState(40);

  return (
    <Slider.Root
      label="Volume"
      min={0}
      max={100}
      step={5}
      value={volume}
      onValueChange={setVolume}
      onValueCommit={setCommitted}
    />
  );
}
```

## Props

### `Slider.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Required visible and accessible name. |
| `min` | `number` | `0` | Lower bound of the range. |
| `max` | `number` | `min + 100` | Upper bound of the range. |
| `step` | `number` | `undefined` (`1` when `variant="stepped"`) | Step increment for snapping and adjustments. |
| `value` | `number` | — | Controlled numeric value (clamped to `[min, max]`). |
| `defaultValue` | `number` | `min` | Initial uncontrolled value. |
| `onValueChange` | `(value: number, details: ActionDetails) => void` | — | Called on each value update during drag or adjustment. |
| `onValueCommit` | `(value: number, details: ActionDetails) => void` | — | Called once when a drag finishes or a discrete action settles with a changed value. |
| `formatValue` | `(value: number) => string` | `String` | Formats both `Slider.Value` and the native accessibility value description. |
| `variant` | `"continuous" \| "stepped"` | `"stepped"` if `step` set, else `"continuous"` | Controls snapping during dragging. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Track touch target height (`44`, `48`, or `56` pt). |
| `disabled` | `boolean` | `false` | Disables user, agent, and controller changes. |
| `styles` | `PartStyles<SliderPart, SliderVariant, SliderSize, SliderState>` | — | Per-part style overrides. |
| `api` | `Controller<SliderActions>` | — | Imperative controller created with `sliderPrimitive.createApi()`. |
| `agentId` | `string` | — | Stable agent identity when rendered in recyclable rows. |
| `layout` | `SharedViewProps["layout"]` | — | Additional layout props merged onto the root container. |
| `children` | `ReactNode` | Default header + track | Custom part composition. |

### `Slider.Track`, `Slider.Thumb`, `Slider.Label`, `Slider.Value`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `SliderPart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `ReactNode` / `string` | From root props | Optional `<Slider.Thumb />` (on `Track`) or text override (on `Label`/`Value`). |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `setValue` | `(value: number, source?: ActionSource) => ChangeStatus` | Clamps, updates, and commits an explicit finite number (`"refused"` for `NaN`/`Infinity`). |
| `increment` | `(source?: ActionSource) => ChangeStatus` | Advances by one step (or 1% of range when continuous). |
| `decrement` | `(source?: ActionSource) => ChangeStatus` | Moves back by one step (or 1% of range when continuous). |

## Styles

Style resolvers receive `{ tokens, variant, size, state }` where `state` is `{ min: number; max: number; step?: number; disabled: boolean; value: number }`.

```tsx
import { Slider } from "nitro-blocks/slider";

<Slider.Root
  label="Temperature"
  defaultValue={22}
  styles={{
    track: ({ tokens }) => ({ text: { color: tokens.colors.warning } }),
    thumb: ({ tokens }) => ({ text: { color: tokens.colors.warning } }),
  }}
/>
```

Custom parts inside `Slider.Root` resolve their styles with `useSliderPart(props, "label")`.

## Accessibility

`Slider.Track` exposes the native adjustable slider with `accessibilityLabel`, formatted `accessibilityValue`, and native increment/decrement actions (`accessibilityIncrement`/`accessibilityDecrement` on iOS, `Slider` adjustable semantics on Android). `Slider.Label` and `Slider.Value` are hidden from duplicate assistive focus. Touch drags on stepped sliders trigger `selectionChanged()` haptics when the snapped step changes; VoiceOver, TalkBack, and keyboard adjustments report `details.source === "user"` without haptics.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `setValue` | `number` (finite) | Sets and commits a value within `[min, max]`. |
| `increment` | none | Advances by one step and settles controlled updates. |
| `decrement` | none | Decreases by one step and settles controlled updates. |

Values and ranges are automatically redacted inside a secret `AgentScope`.

## Platform notes

Each platform draws the thumb and track with its native slider.
