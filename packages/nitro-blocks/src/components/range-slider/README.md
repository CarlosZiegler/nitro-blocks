# RangeSlider

Adjusts a bounded `[min, max]` numeric interval using two non-crossing thumbs with an optional live-coloured histogram behind the track, two-way synced numeric min/max fields, open-ended max formatting (such as `"1400+"`), configurable `step` and `minDistance`, and tactile ticks.

Use `RangeSlider` for filter intervals like price, duration, or distance where both lower and upper bounds matter; use `Slider` for a single scalar value.

## Installation

See the [installation guide](https://nitroui.zietec.dev/docs/installation/) to add the kit to your app.

## Usage

```tsx
import { RangeSlider } from "nitro-blocks/range-slider";

export function PriceRange() {
  return (
    <RangeSlider.Root
      label="Price range"
      min={0}
      max={1400}
      step={20}
      minDistance={60}
      defaultValue={[180, 1400]}
      openEndedMax
      prefix="$"
      histogram={[2, 8, 18, 34, 40, 28, 16, 8, 4]}
      showFields
    />
  );
}
```

## Anatomy

```tsx
import { RangeSlider } from "nitro-blocks/range-slider";

<RangeSlider.Root
  label="Price range"
  min={0}
  max={1400}
  step={20}
  minDistance={60}
  defaultValue={[180, 1400]}
  openEndedMax
  prefix="$"
  histogram={[4, 12, 24, 38, 30, 18, 8]}
>
  <RangeSlider.Label />
  <RangeSlider.Value />
  <RangeSlider.Track>
    <RangeSlider.Histogram />
    <RangeSlider.Thumb />
  </RangeSlider.Track>
  <RangeSlider.Fields>
    <RangeSlider.MinField />
    <RangeSlider.MaxField />
  </RangeSlider.Fields>
</RangeSlider.Root>;
```

| Part | Description |
| --- | --- |
| `RangeSlider.Root` | Manages `[low, high]` state, non-crossing clamping, drag/commit lifecycle, controller, and agent actions. |
| `RangeSlider.Label` | Visible range label (hidden from duplicate screen-reader focus). |
| `RangeSlider.Value` | Formatted live range summary (e.g. `"$180 – $1400+"`). |
| `RangeSlider.Track` | Native two-thumb range slider host with live-coloured histogram bars and per-thumb adjustable accessibility. |
| `RangeSlider.Histogram` | Style slot controlling active and inactive histogram bar colors. |
| `RangeSlider.Thumb` | Style slot controlling thumb surface and border colors. |
| `RangeSlider.Tooltip` | Style slot for the bubble that `showValueTooltip` shows above the active thumb during a touch drag. |
| `RangeSlider.Fields` | Horizontal row hosting synced minimum and maximum numeric fields. |
| `RangeSlider.MinField` | Synced numeric input editing the lower bound without crossing `high - minDistance`. |
| `RangeSlider.MaxField` | Synced numeric input editing the upper bound with `"1400+"` open-ended formatting support. |

## Props

### `RangeSlider.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Required visible and accessible name for the range slider. |
| `minLabel` | `string` | `"Minimum"` | Localized label for the lower thumb and `MinField`. |
| `maxLabel` | `string` | `"Maximum"` | Localized label for the upper thumb and `MaxField`. |
| `min` | `number` | `0` | Lower bound of the range. |
| `max` | `number` | `min + 100` | Upper bound of the range. |
| `step` | `number` | `undefined` (`1` when `variant="stepped"`) | Step increment for snapping and haptic ticks. |
| `minDistance` | `number` | `step ?? 0` | Minimum allowed separation between the two thumbs. |
| `value` | `RangeValue` | `undefined` | Controlled `[low, high]` tuple. |
| `defaultValue` | `RangeValue` | `[min, max]` | Initial uncontrolled `[low, high]` tuple. |
| `onValueChange` | `(value: RangeValue, details: ActionDetails) => void` | `undefined` | Called once after a changed touch drag ends and on each accepted field or accessibility edit. |
| `onValueCommit` | `(value: RangeValue, details: ActionDetails) => void` | `undefined` | Called once when a drag, field commit, or discrete action settles. |
| `openEndedMax` | `boolean` | `false` | Formats max as open-ended (e.g. `"1400+"`) when upper value equals `max`. |
| `openEndedMaxSuffix` | `string` | `"+"` | Suffix appended when `openEndedMax` is active at `max`. |
| `histogram` | `readonly number[]` | `undefined` | Optional distribution buckets drawn and coloured live behind the track. |
| `histogramHeight` | `number` | `56` | Height of the histogram area in points/dp when `histogram` is provided. |
| `showFields` | `boolean` | `false` | Renders synced `MinField` and `MaxField` in the default anatomy. |
| `showValueTooltip` | `boolean` | `false` | Shows a bubble with the formatted value above the active thumb while a touch drag is active. Hidden from accessibility; the thumb's accessible value carries the same text. |
| `updateOn` | `"live" \| "commit"` | `"commit"` | When touch drags notify the owner. `"commit"` fires `onValueChange` and then `onValueCommit` once, with the released tuple. `"live"` fires `onValueChange` for every changed snapped tuple during the drag and `onValueCommit` once on release. In both modes the thumb, readout, fields and tooltip follow the finger. |
| `prefix` | `string` | `undefined` | Prefix prepended by the default bound formatter (e.g. `"$"`). |
| `suffix` | `string` | `undefined` | Suffix appended by the default bound formatter (e.g. `" km"`). |
| `formatValue` | `(value: number, context: RangeFormatContext) => string` | Default formatter | Custom formatter for readouts, fields, and VoiceOver/TalkBack descriptions. |
| `parseValue` | `(text: string) => number \| null` | `parseRangeInput` | Custom parser for user input in synced fields. |
| `variant` | `"continuous" \| "stepped"` | `"stepped"` if `step` set, else `"continuous"` | Controls snapping during dragging. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Track touch target height (`44`, `48`, or `56` pt). |
| `disabled` | `boolean` | `false` | Disables user, field, agent, and controller changes. |
| `reducedMotion` | `boolean` | `false` | Local reduced motion override combined with `theme.reducedMotion`. |
| `styles` | `RangeSliderStyles` | `undefined` | Per-part style overrides. |
| `api` | `Controller<RangeSliderActions>` | `undefined` | Imperative controller created with `rangeSliderPrimitive.createApi()`. |
| `agentId` | `string` | `undefined` | Stable agent identity when rendered in recyclable rows. |
| `layout` | `SharedViewProps["layout"]` | `undefined` | Additional layout props merged onto the root container. |
| `children` | `ReactNode` | Default header, track, and optional fields | Custom part composition. |

### `RangeSlider.Track`, `RangeSlider.Histogram`, `RangeSlider.Thumb`, `RangeSlider.Tooltip`, `RangeSlider.Fields`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `RangeSliderPart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `ReactNode` | — | Optional `<RangeSlider.Histogram />` / `<RangeSlider.Thumb />` / `<RangeSlider.Tooltip />` style slots on `Track`, or custom fields inside `Fields`. |

### `RangeSlider.Label`, `RangeSlider.Value`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `RangeSliderPart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `string` | From root props | Optional text override. |

### `RangeSlider.MinField`, `RangeSlider.MaxField`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `RangeSliderPart` | `"minField"` / `"maxField"` | Overrides the style slot resolved from `styles`. |
| `label` | `string` | `minLabel` / `maxLabel` | Overrides the field caption and accessible name. |

## Variants and sizes

`variant` selects `"continuous"` or `"stepped"` (defaults to `"stepped"` when `step` is provided, else `"continuous"`). `size` supports `"sm"`, `"md"` (default), and `"lg"`, keeping at least a 44 pt touch target height.

```tsx
import { RangeSlider } from "nitro-blocks/range-slider";

<>
  <RangeSlider.Root label="Compact" size="sm" defaultValue={[20, 75]} suffix="%" />
  <RangeSlider.Root label="Large" size="lg" variant="stepped" step={10} defaultValue={[30, 80]} />
</>;
```

## States

Pass `disabled` to lock both thumbs, disable synced text fields, suppress change/commit callbacks, and dim captions with `tokens.opacity.disabled`.

```tsx
import { RangeSlider } from "nitro-blocks/range-slider";

<RangeSlider.Root label="Locked budget" min={0} max={1200} defaultValue={[200, 900]} prefix="$" disabled />;
```

## Controlled

Provide `value` (`readonly [number, number]`) and `onValueChange` to control both bounds. `onValueCommit` fires once when a drag finishes, a field commits on Done/blur, or a discrete action settles with a changed tuple.

`updateOn` chooses how often a touch drag calls `onValueChange`. Keep the default `"commit"` when the owner does expensive work per change (filtering, network requests): it receives one `onValueChange` and one `onValueCommit` when the finger lifts. Use `"live"` when the owner should follow the finger, for example a result count; `onValueCommit` still fires once on release. While the finger is down the slider shows the tuple under the finger, even when a controlled owner has not applied it yet. If the owner refuses the released tuple, the thumbs return to `value`. Accessibility increments, fields, the controller and agent actions are single steps and notify immediately in both modes.

```tsx
import { useState } from "react";
import { RangeSlider, type RangeValue } from "nitro-blocks/range-slider";

export function LiveRangeExample() {
  const [range, setRange] = useState<RangeValue>([20, 80]);

  return (
    <RangeSlider.Root
      label="Budget"
      min={0}
      max={100}
      value={range}
      onValueChange={setRange}
      updateOn="live"
      showValueTooltip
    />
  );
}
```

```tsx
import { useState } from "react";
import { RangeSlider, type RangeValue } from "nitro-blocks/range-slider";

export function ControlledRangeExample() {
  const [range, setRange] = useState<RangeValue>([180, 1400]);

  return (
    <RangeSlider.Root
      label="Price range"
      min={0}
      max={1400}
      step={20}
      minDistance={60}
      openEndedMax
      prefix="$"
      value={range}
      onValueChange={setRange}
      showFields
    />
  );
}
```

## Styles

Style resolvers receive `{ tokens, variant, size, state }` where `state` is `{ min: number; max: number; step?: number; minDistance: number; disabled: boolean; value: RangeValue; openEndedMax: boolean; isMaxOpenEnded: boolean; activeThumb: RangeThumb | null }`.

```tsx
import { RangeSlider } from "nitro-blocks/range-slider";

<RangeSlider.Root
  label="Price range"
  histogram={[4, 12, 20, 14, 6]}
  styles={{
    histogram: ({ tokens }) => ({
      text: { color: tokens.colors.accent },
      style: { background: tokens.chart.track },
    }),
  }}
/>;
```

Custom children inside `RangeSlider.Root` resolve styles with `useRangeSliderPart(props, "label")`.

## Controller API

```tsx
import { RangeSlider, rangeSliderPrimitive } from "nitro-blocks/range-slider";

const api = rangeSliderPrimitive.createApi();
<RangeSlider.Root label="Budget" min={0} max={1000} step={50} api={api} />;
api.current?.setRange([100, 800]);
```

| Action | Signature | Result |
| --- | --- | --- |
| `setRange` | `(value: RangeValue, source?: ActionSource) => ChangeStatus` | Clamps, prevents crossing, updates, and commits `[low, high]`. |
| `setMin` | `(value: number, source?: ActionSource) => ChangeStatus` | Moves lower bound up to `high - minDistance`. |
| `setMax` | `(value: number, source?: ActionSource) => ChangeStatus` | Moves upper bound down to `low + minDistance`. |
| `incrementMin` | `(source?: ActionSource) => ChangeStatus` | Advances lower bound by one step (or 1% when continuous). |
| `decrementMin` | `(source?: ActionSource) => ChangeStatus` | Decreases lower bound by one step. |
| `incrementMax` | `(source?: ActionSource) => ChangeStatus` | Advances upper bound by one step. |
| `decrementMax` | `(source?: ActionSource) => ChangeStatus` | Decreases upper bound by one step. |
| `reset` | `(source?: ActionSource) => ChangeStatus` | Resets the range to `[min, max]`. |

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `setRange` | `[number, number]` | Clamps and commits both bounds without crossing. |
| `setMin` | `number` | Adjusts the lower bound. |
| `setMax` | `number` | Adjusts the upper bound. |
| `incrementMin` | none | Advances lower bound by one step. |
| `decrementMin` | none | Decreases lower bound by one step. |
| `incrementMax` | none | Advances upper bound by one step. |
| `decrementMax` | none | Decreases upper bound by one step. |
| `reset` | none | Resets to `[min, max]`. |

Values and ranges are automatically redacted inside a secret `AgentScope`.

## Accessibility

On iOS, `RangeSlider.Track` exposes two independent `.adjustable` `UIAccessibilityElement`s—one per thumb—each with a 44×44 pt focus frame, localized label (`"Price range, Minimum"` / `"Price range, Maximum"`), formatted value (`"$180"` / `"$1400+"`), and native increment/decrement actions. On Android, Material `RangeSlider` exposes two virtual TalkBack nodes with adjustable actions. Touch drags play native selection haptic ticks on each snapped step without firing for assistive or API updates. When drag reports are on (`updateOn="live"` or `showValueTooltip`), each thumb's accessible value follows the tuple under the finger during a touch drag, also in `updateOn="commit"`, so assistive technologies read the same text as the `showValueTooltip` bubble. The bubble itself is hidden from accessibility and nothing is announced separately, which avoids duplicate speech.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Implementation | Custom `UIControl` drawing the live-coloured histogram, track, and two thumbs natively with two adjustable `UIAccessibilityElement`s and `UISelectionFeedbackGenerator` ticks. | Material `RangeSlider` (`setMinSeparationValue`) paired with a synchronized native `Canvas` histogram view updated on the UI thread. Material's floating label is off; `showValueTooltip` draws the bubble on both platforms. |
| Drag reports | Once on release. With `updateOn="live"` or `showValueTooltip`, also once per changed snapped tuple while the finger moves, without blocking the UI thread. Until the first report of a drag, JS writes nothing to the thumbs, so a re-render cannot move them from under the finger. | Same as iOS. |

## Related

- [`Slider`](../slider/README.md)
- [`Input`](../input/README.md)
