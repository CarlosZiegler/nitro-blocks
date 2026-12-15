# Progress

Progress shows how far a task has gone, or that a task is still running. Use the bar when you know the value. Use the spinner when you do not. For a circular value, use Gauge.

The bar and the spinner are native controls. The label and the value are composed on top and hidden from assistive tech so the native control is the only thing that speaks.

## Anatomy

```tsx
import { Progress } from "nitro-blocks/progress";

<Progress.Root label="Syncing library" value={64}>
  <Progress.Label />
  <Progress.Value />
  <Progress.Track>
    <Progress.Indicator />
  </Progress.Track>
</Progress.Root>
```

| Part | Description |
| --- | --- |
| `Root` | Host for the state, the agent entry, and the default layout. |
| `Label` | Visible name. Hidden from VoiceOver because the native control already has it. |
| `Value` | Visible percent, such as `64%`. Also hidden from VoiceOver. |
| `Track` | Slot that hosts the native bar. |
| `Indicator` | The native bar fill or the native spinner. |

Omitting the children renders that anatomy for you. A spinner renders `Indicator` and `Label` only.

## Usage

```tsx
import { Progress } from "nitro-blocks/progress";

export function Sync() {
  return <Progress.Root label="Syncing library" value={64} />;
}
```

## Variants and sizes

`variant` is `bar` (default) or `spinner`. `size` is `sm`, `md`, or `lg`. `md` is the default.

`intent` colors the indicator: `accent` (default), `success`, `warning`, or `danger`.

```tsx
import { Progress } from "nitro-blocks/progress";

<>
  <Progress.Root label="Backup" value={100} intent="success" size="sm" />
  <Progress.Root label="Checking status" variant="spinner" size="lg" />
</>
```

## States

A bar with no finite `value` is indeterminate and renders as a spinner. A bar at the maximum is complete and not busy. A spinner is always busy. There is no disabled state: progress is not a control.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Accessible name. Required. |
| `variant` | `"bar" \| "spinner"` | `"bar"` | Determinate bar or spinner. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Bar thickness or spinner diameter. |
| `intent` | `"accent" \| "success" \| "warning" \| "danger"` | `"accent"` | Indicator color. |
| `value` | `number` | — | Current value. Omit it for an indeterminate spinner. |
| `min` | `number` | `0` | Lower bound. |
| `max` | `number` | `100` | Upper bound. |
| `valueText` | `string` | percent | Spoken value and the visible `Value` text. |
| `formatValue` | `(state: ProgressState) => string` | — | Custom spoken value and visible `Value` text. Ignored when `valueText` is set. |
| `busyLabel` | `string` | — | Spoken busy description. |
| `animating` | `boolean` | `true` when motion is allowed | Passed to the native control. Reduced motion forces it off, even when this is `true`. |
| `announceUpdates` | `boolean` | `false` | Speaks throttled updates as the value moves. |
| `onAnnounce` | `(message: string) => void` | — | Receives the announcement instead of the platform. |
| `styles` | `ProgressProps["styles"]` | — | Per-part style resolvers. |
| `api` | `Controller<ProgressActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |
| `children` | `ReactNode` | Variant anatomy | Replace the default progress content. |

### Track

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `ProgressPart` | `"track"` | Overrides the style slot resolved from `styles`. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the native control. |
| `children` | `ReactNode` | `Indicator` | Content that hosts the indicator. |

### Indicator

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `ProgressPart` | `"indicator"` | Overrides the style slot resolved from `styles`. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the native control after the `Track` layout. |

### Label, Value

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `ProgressPart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `string` | From root props | Optional text override. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => ProgressState` | Value, bounds, percent, whether it is indeterminate, complete, or busy, and the intent. |

Progress has no write actions. The parent changes `value`.

## Styles

`ProgressState` contains `value: number | undefined`, `min: number`, `max: number`, `ratio: number`, `percent: number`, `indeterminate: boolean`, `complete: boolean`, `busy: boolean`, `intent: ProgressIntent`.

The resolver receives `tokens`, `variant`, `size`, and `state` (`ProgressState`).

```tsx
import { Progress } from "nitro-blocks/progress";

<Progress.Root
  label="Syncing library"
  value={40}
  styles={{
    track: ({ tokens }) => ({ style: { background: tokens.colors.default } }),
    indicator: ({ tokens, state }) => ({ style: { background: tokens.colors[state.intent] } }),
    label: ({ tokens }) => ({ text: { color: tokens.colors.foreground } }),
  }}
/>
```

Custom parts inside `Progress.Root` resolve their styles with `useProgressPart(props, "label")`.

## Accessibility

The native control is one progress bar. Its name is `label`. A determinate bar speaks the percent (or `valueText`). A spinner speaks `busyLabel` while it is busy. The visible label and percent are `accessibilityHidden`, so they are not read twice. Spoken updates are throttled and always allow the completion announcement once.

## Agent API

Read-only. Role `progressbar`. The value is the percent, or `null` when the control is indeterminate. State is `{ busy }`. There are no actions.
