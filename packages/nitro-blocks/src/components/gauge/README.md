# Gauge

Gauge draws a circular value, such as storage used or a score. The ring is native: a track and a progress arc with rounded caps. The number and the caption in the center are composed and hidden from assistive tech, so the ring speaks once.

Use Progress for a bar or a spinner. Gauge has no indeterminate state.

## Anatomy

```tsx
import { Gauge } from "nitro-blocks/gauge";

<Gauge.Root label="Storage" value={64} size="lg">
  <Gauge.Value />
  <Gauge.Label />
</Gauge.Root>
```

| Part | Description |
| --- | --- |
| `Root` | Sizes the ring and registers the agent entry. |
| `Label` | Center caption. Hidden on the small size unless you place it yourself. |
| `Value` | Center text, such as `64%`. |

## Usage

```tsx
import { Gauge } from "nitro-blocks/gauge";

export function Storage() {
  return <Gauge.Root label="Storage" value={64} />;
}
```

## Variants and sizes

`size` is `sm` (48), `md` (84), or `lg` (120). `md` is the default. Stroke is 4, 7, and 10 points. `intent` colors the arc: `accent` (default), `success`, `warning`, or `danger`.

```tsx
import { Gauge } from "nitro-blocks/gauge";

<Gauge.Root label="Done" value={100} size="md" intent="success" />
```

The small ring shows the value only in the default layout, because a caption does not fit. Pass `Gauge.Label` as a child when you want it.

## States

The value is clamped to `min`…`max`. The first prop batch snaps to that value, including a value that is not zero. Later changes animate over 0.35s unless `animating` is false or the theme asks for reduced motion. A label or color update that keeps the same value does not cancel the running animation. Reduced motion cancels it and snaps.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Accessible name and the default caption. Required. |
| `value` | `number` | `0` | Current value. |
| `min` | `number` | `0` | Lower bound. |
| `max` | `number` | `100` | Upper bound. |
| `intent` | `"accent" \| "success" \| "warning" \| "danger"` | `"accent"` | Arc color. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Diameter. |
| `valueText` | `string` | `"{percent} percent"` | Spoken value, for example `64 percent`. |
| `formatValue` | `(state: GaugeState) => string` | — | Custom spoken value. |
| `animating` | `boolean` | `true` | Animates changes. Ignored when motion is reduced. |
| `styles` | `GaugeProps["styles"]` | — | Per-part style resolvers. |
| `api` | `Controller<GaugeActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |
| `children` | `ReactNode` | Value and optional label | Custom content centered inside the ring. |

### Label and Value

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `GaugePart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `string` | From root props | Optional text override. |

Both are inside a hidden accessibility container.

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => GaugeState` | Clamped value, bounds, ratio, rounded percent, and intent. |

## Styles

`GaugeState` contains `value: number`, `min: number`, `max: number`, `ratio: number`, `percent: number`, `intent: GaugeIntent`.

The resolver receives `tokens`, `variant` (the intent), `size`, and `state`. The ring reads its track from `background` and its arc from `borderColor`.

```tsx
import { Gauge } from "nitro-blocks/gauge";

<Gauge.Root
  label="Storage"
  value={64}
  styles={{
    ring: ({ tokens }) => ({
      style: { background: tokens.colors.default, borderColor: tokens.colors.accent },
    }),
    value: ({ tokens }) => ({ text: { color: tokens.colors.foreground } }),
  }}
/>
```

Custom parts inside `Gauge.Root` resolve their styles with `useGaugePart(props, "label")`.

## Accessibility

The native ring is the accessibility element. Its name is `label`. Its value is the spoken string, `64 percent` by default. The center text is `accessibilityHidden`. The agent value is the percent number, and the agent text is the spoken string.

## Agent API

Read-only. Role `progressbar`. The value is the percent. The text is the spoken string. State is `{ busy: false }`. There are no actions.
