# LineChart

LineChart draws one or more series as smooth lines, with an optional gradient area under them. The line traces itself in from the left on first appearance, morphs from what is on screen when the data changes, and follows a finger: slide sideways (or touch and hold) to scrub, and a crosshair, dots and a tooltip snap from point to point with a selection tick. Axes, grid, reference lines, shaded bands and markers are parts and props.

The geometry is computed once in TypeScript (`nitro-blocks/charts`) and drawn by a native host: Core Animation layers on iOS, a `Canvas` on Android. Above 2,000 points per series (or with `rendering="samples"`) the chart sends its values to the host once instead, and the host keeps them in the shared C++ core and reduces them to the screen: about one point per two pixels with LTTB (`reduction="lttb"`), or every bucket's lowest and highest value (`"minmax"`) for dense or financial data. Scrubbing a 100,000-point series stays on the native side: the crosshair snaps to the nearest sample on every frame, and the tooltip hears about it 30 times a second. VoiceOver and TalkBack then step through 24 ranges, each read as its first and last category and the lowest and highest value. Use `variant="area"` for an area chart, BarChart for categories you compare, Sparkline for a word-sized trend, and LiveLine for values that stream in.

## Anatomy

```tsx
import { LineChart } from "nitro-blocks/line-chart";

const months = ["Jan", "Feb", "Mar"];
const series = [{ key: "visits", label: "Visits", values: [1200, 1350, 1600] }];

<LineChart.Root label="Visitors" categories={months} series={series} variant="area">
  <LineChart.Value />
  <LineChart.Plot>
    <LineChart.Tooltip />
    <LineChart.Status />
  </LineChart.Plot>
  <LineChart.XAxis />
  <LineChart.Legend />
</LineChart.Root>
```

| Part | Description |
| --- | --- |
| `Root` | Computes the scales, ticks and path data, owns the selection and registers the agent entry. |
| `Plot` | The value axis beside the native host. Its children are drawn over the plot; by default the tooltip and the status overlay. |
| `YAxis` | Tick labels left of the plot. `Plot` places it; use it alone only in a custom plot row. |
| `XAxis` | Category labels under the plot, thinned to `maxXLabels`. Edge labels stay inside the plot. |
| `Tooltip` | A card that follows the selected point and flips to stay inside the plot. |
| `Legend` | A swatch and name per series. The default anatomy shows it for two or more series. Each item hides and shows its series (`toggleSeries`): the line fades out and the value axis refits to the rest. |
| `Value` | The selected value, or the latest value of the first series. |
| `Status` | The loading shimmer, or the empty and error text. |

## Usage

```tsx
import { LineChart } from "nitro-blocks/line-chart";

export function Visitors({ months, visits }: { months: string[]; visits: number[] }) {
  return (
    <LineChart.Root
      label="Visitors"
      summary="Visitors rose from 1,200 to 3,400 this year."
      categories={months}
      series={[{ key: "visits", label: "Visits", values: visits }]}
      variant="area"
      endDot
    />
  );
}
```

`categories` and every `label` are user-facing text: pass them from the app's string catalog. `formatValue` formats values for the axis, the tooltip and VoiceOver; the default prints plain digits without grouping or units.

## Variants and sizes

`variant` is `line` (default) or `area`. With `area`, `fill` is `gradient` (fades toward the baseline, default) or `solid`. `curve` is `monotone` (default; never overshoots the data), `linear` or `step`. `size` sets the plot height: `sm` 140, `md` 200 (default), `lg` 260, or pass `height`.

`references` draws dashed horizontal lines at values, `bands` shades value ranges, and `markers` puts a dot on a point (`{ index, series }`, the first series by default). `endDot` marks the last point.

## States

`status` is `ready` (default), `loading`, `empty` or `error`. Loading draws a placeholder wave in `chart.track` under a shimmer; empty and error draw the grid and `statusText` in the middle. Pass a localized `statusText` for each; it is also what VoiceOver reads while not ready. Nothing is selectable until the chart is ready.

Values that are `null` or missing leave a gap: the line stops and starts again after it. Every category keeps its point, so labels, points and selection always line up.

## Controlled

Selection is the chart's value. Uncontrolled, use `defaultSelectedIndex`. Controlled, pass `selectedIndex` and update it in `onSelectionChange(index, details)`. `index` is `null` when the selection clears. `details.source` is `user`, `agent` or `api`, and `details.reason` is `scrub`, `release` (the finger lifted), `tap`, `accessibility` or `action`.

```tsx
import { useState } from "react";
import { LineChart } from "nitro-blocks/line-chart";

export function Picker({ months, values }: { months: string[]; values: number[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  return (
    <LineChart.Root
      label="Revenue"
      categories={months}
      series={[{ key: "revenue", label: "Revenue", values }]}
      selectedIndex={selected}
      onSelectionChange={(index) => setSelected(index)}
    />
  );
}
```

While a finger is down the native host shows its own selection and ignores `selectedIndex`. When the finger lifts, and after every change a person makes, it shows `selectedIndex` again, so a change the owner refuses or does not apply yet disappears. A scrub clears on lift (`interaction="scrub"`, the default); `interaction="none"` turns touch off.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Accessible name. Required. |
| `summary` | `string` | — | What VoiceOver and TalkBack read before a point is selected. Localized. |
| `categories` | `readonly string[]` | — | One label per point, for the x axis, the tooltip and the spoken points. |
| `series` | `readonly ChartSeries[]` | — | `{ key, label, values, color? }`. Colors default to `tokens.chart.series` in order. |
| `variant` | `"line" \| "area"` | `"line"` | `area` fills under each line. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Plot height 140, 200 or 260. |
| `height` | `number` | — | Plot height in points, instead of `size`. |
| `curve` | `"monotone" \| "linear" \| "step"` | `"monotone"` | How points are joined. |
| `fill` | `"gradient" \| "solid"` | `"gradient"` | Area fill with `variant="area"`. |
| `strokeWidth` | `number` | `2.25` | Line width in points. |
| `yDomain` | `DomainOptions` | — | `min`, `max`, `includeZero`, `nice`, `tickCount` of the value axis. |
| `references` | `readonly LineReference[]` | — | Dashed lines at `{ value }`. |
| `bands` | `readonly LineBand[]` | — | Shaded ranges `{ from, to }`. |
| `markers` | `readonly LineMarker[]` | — | Dots at `{ index, series? }`. |
| `endDot` | `boolean` | `false` | A dot on the last point of the first series. |
| `showYAxis` | `boolean` | `true` | Tick labels left of the plot. |
| `showGrid` | `boolean` | `true` | Horizontal grid lines at the ticks. |
| `maxXLabels` | `number` | `6` | How many category labels fit under the plot. |
| `status` | `"ready" \| "loading" \| "empty" \| "error"` | `"ready"` | Data state. |
| `statusText` | `string` | — | Localized text for the empty and error states, spoken while not ready. |
| `formatValue` | `(value: number, series: ChartSeries) => string` | Plain digits | Value text for ticks, tooltip, readout and speech. |
| `formatPoint` | `(index: number) => string` | Category and values | Spoken label of a point. |
| `selectedIndex` | `number \| null` | — | Controlled selection. |
| `defaultSelectedIndex` | `number \| null` | — | Initial uncontrolled selection. |
| `onSelectionChange` | `(index: number \| null, details: ChartSelectionDetails) => void` | — | Every selection change, with `source` and `reason`. |
| `interaction` | `"scrub" \| "none"` | `"scrub"` | Touch behavior. |
| `animating` | `boolean` | `true` | Draw in and animate changes. Reduced motion always wins. |
| `styles` | `LineChartProps["styles"]` | — | Per-part style resolvers. |
| `api` | `Controller<LineChartActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `rendering` | `"auto" \| "geometry" \| "samples"` | `"auto"` | `samples` lets the native host keep and reduce the values; `auto` picks it above 2,000 points per series. |
| `reduction` | `"auto" \| "lttb" \| "minmax" \| "none"` | `"auto"` | How samples denser than the screen are reduced. `auto` keeps every sample up to one per pixel, then LTTB. |
| `toggleSeries` | `boolean` | `true` with 2+ series | Legend items hide and show their series. The last visible series stays. |
| `defaultHiddenSeries` | `readonly string[]` | — | Series keys hidden at first. |
| `hiddenSeries` | `readonly string[]` | — | Hidden series keys, controlled; pair with `onSeriesToggle`. |
| `onSeriesToggle` | `(key: string, visible: boolean) => void` | — | Called when a legend item hides or shows a series. |
| `legendHint` | `string` | — | Spoken hint of a legend item. Localized. |
| `tooltipVariant` | `"opaque" \| "glass"` | `"opaque"` | `glass` puts the tooltip on Liquid Glass where the theme has it. |
| `scrubFade` | `number` | `0.35` | Opacity of the line right of the crosshair while scrubbing; `1` keeps it. |
| `hostRef` | `Ref<NativeChartView>` | — | The native host, for benchmarks and tests (`nitro-blocks/chart-benchmark`). |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |
| `children` | `ReactNode` | Plot, axis, legend | Custom anatomy. |

### Plot, Tooltip, Value and Status

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `LineChartPart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `ReactNode` | Part default | `Plot`: overlays; `Tooltip`: card content; `Value` and `Status`: a string. |

### XAxis, YAxis and Legend

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `LineChartPart` | Matching part name | Overrides the style slot resolved from `styles`. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `selectPoint` | `(index: number, source?: ActionSource) => ChangeStatus` | Selects a point. `unavailable` for an index out of range, `requested` when controlled. |
| `clearSelection` | `(source?: ActionSource) => ChangeStatus` | Clears the selection. |
| `getState` | `() => LineChartSnapshot` | `selected`, `count`, `series` and `status`. |

## Styles

The resolver receives `tokens`, `variant`, `size` and `state` (`selected`, `status`, `series`). The native host reads the grid color from `grid.style.borderColor`, the crosshair from `crosshair.style.borderColor` and the dot halo from `crosshair.style.background`. Series colors come from `series[].color` or `tokens.chart.series`.

```tsx
import { LineChart } from "nitro-blocks/line-chart";

const months = ["Jan", "Feb", "Mar"];
const series = [{ key: "visits", label: "Visits", values: [1200, 1350, 1600] }];

<LineChart.Root
  label="Visitors"
  categories={months}
  series={series}
  styles={{
    grid: ({ tokens }) => ({ style: { borderColor: tokens.colors.separator } }),
    tooltip: ({ tokens }) => ({ style: { background: tokens.colors.accentSoft } }),
    value: ({ tokens }) => ({ text: { color: tokens.colors.accent } }),
  }}
/>
```

Custom parts inside `LineChart.Root` resolve their styles with `useLineChartPart(props, "tooltip")`.

## Accessibility

The plot is one accessibility element named `label`. Before a selection it reads `summary`; VoiceOver swipe up and down (adjustable) steps through the points and reads each point's label, the category and the formatted values by default. Each step reports `reason: "accessibility"`. On iOS the chart also provides an `AXChartDescriptor`, so VoiceOver offers Audio Graphs and the chart's data summary. On Android each point is a virtual TalkBack node. Axis labels, the tooltip and the value readout are hidden from assistive tech because the chart speaks them.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `selectPoint` | `{ index: number }` | Same as a scrub to that point; `source` is `agent`. |
| `clearSelection` | none | Clears the selection. |

Role `image`. The value is the selected index or null, the text is the selected point's label or the summary, `options` lists every point's label and `range` is `0…count-1`. No actions while not ready.
