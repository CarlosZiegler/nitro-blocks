# Sparkline

Sparkline is a word-sized chart for a list row or a KPI card: a line, an area or bars, with no axes. It draws in like the larger charts and morphs when its values change. `tone="auto"` colors it as a gain or a loss from its first and last value.

Sparkline is read-only. Use LineChart or BarChart when people need to read individual values.

## Anatomy

```tsx
import { Sparkline } from "nitro-blocks/sparkline";

const weekly = [42, 44, 43, 48, 51];

<Sparkline.Root label="Revenue" values={weekly} />
```

| Part | Description |
| --- | --- |
| `Root` | The native host, sized by `size` or `width` and `height`. |

## Usage

```tsx
import { Sparkline } from "nitro-blocks/sparkline";

export function Revenue({ weekly }: { weekly: number[] }) {
  return <Sparkline.Root label="Revenue" summary="Up 18 percent in 12 weeks" values={weekly} variant="area" tone="auto" />;
}
```

## Variants and sizes

`variant` is `line` (default), `area` or `bar`. `size` is `sm` (56 × 20), `md` (80 × 28, default) or `lg` (120 × 40); `width` and `height` override it, and a `layout` width such as `"100%"` stretches it across a card. `tone` is `accent` (default), `positive`, `negative` or `auto`; `color` sets a color directly. Lines end in a dot unless `endDot` is false.

## States

`null` values leave a gap in a line and no bar. An empty `values` array draws nothing.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Accessible name. Required. |
| `values` | `readonly ChartValue[]` | — | The numbers to draw, oldest first. |
| `summary` | `string` | First → last value | What VoiceOver and TalkBack read. Localized. |
| `variant` | `"line" \| "area" \| "bar"` | `"line"` | Mark. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Box size. |
| `width` | `number` | From `size` | Width in points. |
| `height` | `number` | From `size` | Height in points. |
| `tone` | `"accent" \| "positive" \| "negative" \| "auto"` | `"accent"` | Color by meaning. |
| `color` | `string` | — | A color instead of the tone. |
| `curve` | `"monotone" \| "linear" \| "step"` | `"monotone"` | How points are joined. |
| `endDot` | `boolean` | `true` for lines | A dot on the last value. |
| `formatPoint` | `(index: number) => string` | — | Spoken label per value; with it the sparkline becomes adjustable. |
| `animating` | `boolean` | `true` | Draw in and animate changes. Reduced motion always wins. |
| `styles` | `SparklineProps["styles"]` | — | Per-part style resolvers. |
| `api` | `Controller<SparklineActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the host. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => SparklineState & { first, last }` | The resolved tone, the value count, and the first and last value. |

## Styles

The resolver receives `tokens`, `variant`, `size` and `state` (`tone`, `count`). The host reads the mark color from `plot.style.borderColor`, which defaults to `chart.series[0]`, `chart.positive` or `chart.negative` by tone.

```tsx
import { Sparkline } from "nitro-blocks/sparkline";

const visits = [120, 135, 128, 160];

<Sparkline.Root
  label="Visits"
  values={visits}
  styles={{ plot: ({ tokens }) => ({ style: { borderColor: tokens.colors.warning } }) }}
/>
```

## Accessibility

The sparkline is one image-like element named `label` that reads `summary`, by default the first and the last value. With `formatPoint` it becomes adjustable and steps through the values. On iOS it provides an `AXChartDescriptor`, so VoiceOver can play it as an Audio Graph.

## Agent API

Read-only. Role `image`. The value is the last number and the text is the summary. There are no actions.
