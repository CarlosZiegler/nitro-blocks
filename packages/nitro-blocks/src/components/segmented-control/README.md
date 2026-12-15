# SegmentedControl

Switches between 2 to 4 mutually exclusive views or modes using the native segmented control (`UISegmentedControl` on iOS, `MaterialButtonToggleGroup` on Android). Use `SegmentedControl` for immediate view/filter switching; use `RadioGroup` for longer labeled options or `Tabs` when switching full content panels.

## Anatomy

```tsx
import { SegmentedControl } from "nitro-blocks/segmented-control";

<SegmentedControl.Root label="Project view" defaultValue="list" variant="mixed">
  <SegmentedControl.Segment value="list" label="List">
    <SegmentedControl.Icon iosSymbol="list.bullet" androidDrawable="ic_menu_sort_by_size" />
  </SegmentedControl.Segment>
  <SegmentedControl.Segment value="grid" label="Grid">
    <SegmentedControl.Icon iosSymbol="square.grid.2x2" androidDrawable="ic_menu_gallery" />
  </SegmentedControl.Segment>
</SegmentedControl.Root>
```

| Part | Description |
| --- | --- |
| `SegmentedControl.Root` | Manages single selection, controller attachment, agent registration, optional Liquid Glass shell, and native host. |
| `SegmentedControl.Segment` | Declares one segment option (`value`, `label`, optional `icon`, `disabled`). |
| `SegmentedControl.Label` | Style slot or text override for segment titles. |
| `SegmentedControl.Icon` | Declares platform icons (`iosSymbol`, `androidDrawable`) and icon tint/size style slot. |

## Usage

```tsx
import { SegmentedControl } from "nitro-blocks/segmented-control";

export function SegmentedControlExample() {
  return (
    <SegmentedControl.Root label="Range" defaultValue="week">
      <SegmentedControl.Segment value="day" label="Day" />
      <SegmentedControl.Segment value="week" label="Week" />
      <SegmentedControl.Segment value="month" label="Month" />
    </SegmentedControl.Root>
  );
}
```

## Variants and sizes

`variant` selects `"text"` (default, titles only; icons are ignored), `"icon"`, or `"mixed"`. `"icon"` and `"mixed"` behave the same: a segment shows only its icon when one is supplied and the platform can resolve it, and its title otherwise; the title then becomes the icon's accessibility label. `size` supports `"sm"`, `"md"` (default), and `"lg"`, maintaining at least a 44 pt touch height.

```tsx
import { SegmentedControl } from "nitro-blocks/segmented-control";

<SegmentedControl.Root label="Density" size="sm" defaultValue="a">
  <SegmentedControl.Segment value="a" label="Compact" />
  <SegmentedControl.Segment value="b" label="Standard" />
</SegmentedControl.Root>
```

## States

Pass `disabled` on `SegmentedControl.Root` to disable all segments, or `disabled` on an individual `SegmentedControl.Segment` to lock a single option with explicit disabled text and icon styling.

```tsx
import { SegmentedControl } from "nitro-blocks/segmented-control";

<SegmentedControl.Root label="View" defaultValue="list">
  <SegmentedControl.Segment value="list" label="List" />
  <SegmentedControl.Segment value="grid" label="Grid" />
  <SegmentedControl.Segment value="board" label="Board" disabled />
</SegmentedControl.Root>
```

## Controlled

Provide `value` and `onValueChange` to control selection. Returning without updating `value` or calling `details.preventDefault()` reconciles the native control back to the committed segment.

```tsx
import { useState } from "react";
import { SegmentedControl } from "nitro-blocks/segmented-control";

export function ControlledExample() {
  const [mode, setMode] = useState("map");

  return (
    <SegmentedControl.Root label="Mode" value={mode} onValueChange={setMode}>
      <SegmentedControl.Segment value="map" label="Map" />
      <SegmentedControl.Segment value="satellite" label="Satellite" />
    </SegmentedControl.Root>
  );
}
```

## Liquid Glass

Pass `glass` when placing `SegmentedControl` in a floating navigation layer over content or imagery.

```tsx
import { SegmentedControl } from "nitro-blocks/segmented-control";

<SegmentedControl.Root label="Overlay mode" glass defaultValue="photo">
  <SegmentedControl.Segment value="photo" label="Photo" />
  <SegmentedControl.Segment value="video" label="Video" />
</SegmentedControl.Root>
```

## Props

### `SegmentedControl.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Required accessible name for the control. |
| `options` | `readonly SegmentProps[]` | Derived from `Segment` children | Declarative segment array alternative to children. |
| `value` | `string` | — | Controlled selected segment key. |
| `defaultValue` | `string` | First enabled segment | Initial uncontrolled segment key. |
| `onValueChange` | `(value: string, details: ActionDetails) => void` | — | Called before the selected segment changes. |
| `variant` | `"text" \| "icon" \| "mixed"` | `"text"` | Controls whether segment icons are used. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Control height and title font scale. |
| `glass` | `boolean` | `false` | Wraps the control in a Liquid Glass pill (`MaterialView`) with opaque fallback. |
| `disabled` | `boolean` | `false` | Disables the entire control. |
| `styles` | `PartStyles<SegmentedControlPart, SegmentedControlVariant, SegmentedControlSize, SegmentedControlState>` | — | Per-part style overrides. |
| `api` | `Controller<SegmentedControlActions>` | — | Imperative controller created with `segmentedControlPrimitive.createApi()`. |
| `agentId` | `string` | — | Stable agent identity when rendered in recyclable rows. |
| `layout` | `SharedViewProps["layout"]` | — | Additional layout props merged onto the outer container. |
| `children` | `ReactNode` | — | `SegmentedControl.Segment` children. |

### `SegmentedControl.Segment`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `value` | `string` | — | Unique segment key. |
| `label` | `string` | — | Segment title (also used as icon accessibility label). |
| `icon` | `{ iosSymbol: string; androidDrawable: string }` | — | Optional segment icon when `variant` is `"icon"` or `"mixed"`. |
| `disabled` | `boolean` | `false` | Disables this individual segment. |
| `part` | `SegmentedControlPart` | `"segment"` | Overrides the style slot for the selected pill. |
| `children` | `ReactNode` | — | Label and icon configuration read by the native control. |

### `SegmentedControl.Label`, `SegmentedControl.Icon`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `SegmentedControlPart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `string` | Segment `label` | Optional title override on `Label`; it replaces the segment's visible and spoken title. |
| `iosSymbol` | `string` | Required on `Icon` | SF Symbol name used on iOS. |
| `androidDrawable` | `string` | Required on `Icon` | Drawable resource name used on Android, looked up in the app first and then in `android`. |

The kit resolves `androidDrawable` by name at runtime, so a release build that shrinks resources (`isShrinkResources = true`) removes an app drawable unless it is kept. Add the names to a `res/raw/keep.xml` with `tools:keep`, as the example app does for `@drawable/kit_icon_*`. Drawables from the `android` package, such as `ic_menu_gallery`, are not in the APK and need no rule.

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `select` | `(key: string, source?: ActionSource) => ChangeStatus` | Selects `key`, returning `"disabled"` or `"unavailable"` if ineligible. |

## Styles

Style resolvers receive `{ tokens, variant, size, state }` where `state` is `{ disabled: boolean; value: string | undefined; glass: boolean }`.

```tsx
import { SegmentedControl } from "nitro-blocks/segmented-control";

<SegmentedControl.Root
  label="Accent pill"
  defaultValue="a"
  styles={{
    segment: ({ tokens }) => ({ style: { background: tokens.colors.accentSoft } }),
    label: ({ tokens }) => ({ text: { color: tokens.colors.accentSoftForeground } }),
  }}
>
  <SegmentedControl.Segment value="a" label="Alpha" />
  <SegmentedControl.Segment value="b" label="Beta" />
</SegmentedControl.Root>
```

`useSegmentedControlPart(props, "label")` resolves a part style inside the root's part provider. `SegmentedControl.Root` does not render its children (it reads `Segment`, `Label` and `Icon` as configuration for the native control), so a custom part placed there never renders and the hook has no use outside the family.

## Accessibility

On iOS, `UISegmentedControl` uses `accessibilityContainerType = .semanticGroup`, labels every icon image with its segment title, and applies explicit `.disabled` title attributes. On Android, `MaterialButtonToggleGroup` carries `contentDescription` and explicit enabled/disabled tint state lists. Touch selection plays `selectionChanged()` haptics; agent and API actions never vibrate.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `select` | `string` (segment key) | Selects an enabled segment from the exported `options` list and settles controlled updates. |
