# BarChart

BarChart compares values across categories. Bars grow from the baseline one category after another, morph from their on-screen height when the data changes, and only the far ends are rounded. Tap a bar, or drag across the chart, to select a category: the others dim, a tooltip shows its values and the selection ticks under the finger. Bars can be grouped or stacked, vertical or horizontal, with value labels at their ends.

Use LineChart for a trend over time, RingChart for parts of a whole and Sparkline for a bar trend inside a row.

## Anatomy

```tsx
import { BarChart } from "nitro-blocks/bar-chart";

const days = ["Mon", "Tue", "Wed"];
const series = [{ key: "steps", label: "Steps", values: [6200, 8400, 7100] }];

<BarChart.Root label="Steps" categories={days} series={series} showValues>
  <BarChart.Value />
  <BarChart.Plot>
    <BarChart.ValueLabels />
    <BarChart.Tooltip />
    <BarChart.Status />
  </BarChart.Plot>
  <BarChart.XAxis />
  <BarChart.Legend />
</BarChart.Root>
```

| Part | Description |
| --- | --- |
| `Root` | Computes the value axis, the bar records and the spoken labels, owns the selection and registers the agent entry. |
| `Plot` | The axis gutter beside the native host. Its children are drawn over the plot; by default value labels, the tooltip (left out when a single series prints its values) and status. |
| `YAxis` | Value ticks for vertical bars, category names for horizontal bars. `Plot` places it. |
| `XAxis` | Category names for vertical bars, value ticks for horizontal bars. |
| `ValueLabels` | Each bar's value past its end; a stack shows its positive total above and its negative total below. They fade in once the bars have grown. Shown with `showValues`. |
| `Tooltip` | The selected category's values. |
| `Legend` | A swatch and name per series, shown for two or more series. |
| `Value` | The selected category's value of the first series. |
| `Status` | The loading shimmer, or the empty and error text. |

## Usage

```tsx
import { BarChart } from "nitro-blocks/bar-chart";

export function Steps({ days, steps }: { days: string[]; steps: number[] }) {
  return (
    <BarChart.Root
      label="Steps"
      summary="Steps this week, highest on Saturday."
      categories={days}
      series={[{ key: "steps", label: "Steps", values: steps }]}
      showValues
    />
  );
}
```

## Variants and sizes

`variant` is `grouped` (default; series side by side) or `stacked` (positive values pile up from zero, negative values pile down). `orientation` is `vertical` (default) or `horizontal`; horizontal bars put the category names in the gutter. `size` sets the plot height (`sm` 140, `md` 200, `lg` 260) or pass `height`. `radius` rounds the far ends (6 by default) and `roundBase` the baseline ends too, for pill-shaped bars. `gap` is the share of each category left empty between bars.

## States

`status` is `ready` (default), `loading`, `empty` or `error`. Loading draws placeholder bars in `chart.track` under a shimmer. Empty and error draw the grid and a localized `statusText`. Nothing is selectable until the chart is ready. A `null` or missing value draws no bar, and every category keeps its slot.

## Controlled

Uncontrolled, use `defaultSelectedIndex`. Controlled, pass `selectedIndex` and update it in `onSelectionChange(index, details)`. `details.source` is `user`, `agent` or `api` and `details.reason` is `tap`, `scrub`, `release`, `accessibility` or `action`.

```tsx
import { useState } from "react";
import { BarChart } from "nitro-blocks/bar-chart";

export function Months({ months, values }: { months: string[]; values: number[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  return (
    <BarChart.Root
      label="Spending"
      categories={months}
      series={[{ key: "spent", label: "Spent", values }]}
      selectedIndex={selected}
      onSelectionChange={(index) => setSelected(index)}
    />
  );
}
```

`interaction="tap"` (default) keeps a selection after the finger lifts and a second tap on the same bar clears it. `scrub` clears on lift like a line chart, and `none` turns touch off.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Accessible name. Required. |
| `summary` | `string` | — | Spoken before a bar is selected. Localized. |
| `categories` | `readonly string[]` | — | One label per category. |
| `series` | `readonly ChartSeries[]` | — | `{ key, label, values, color? }`. Colors default to `tokens.chart.series`. |
| `variant` | `"grouped" \| "stacked"` | `"grouped"` | Bar layout. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Plot height 140, 200 or 260. |
| `height` | `number` | — | Plot height in points, instead of `size`. |
| `orientation` | `"vertical" \| "horizontal"` | `"vertical"` | Bar direction. |
| `radius` | `number` | `6` | Corner radius of the far ends. |
| `corner` | `"round" \| "squircle"` | `"squircle"` | Squircle corners ease into the sides like iOS continuous corners; Android draws a wider circular radius. |
| `roundBase` | `boolean` | `false` | Round the baseline ends too. |
| `gap` | `number` | `0.28` | Share of each category step left empty. |
| `yDomain` | `DomainOptions` | — | Bounds and tick count of the value axis. Zero is always included. |
| `references` | `readonly { value: number; label?: string }[]` | — | Dashed lines at values, such as a target. |
| `showValues` | `boolean` | `false` | Value labels at the ends of the bars. |
| `showValueAxis` | `boolean` | `true` | Value ticks beside vertical bars. |
| `showGrid` | `boolean` | `true` | Grid lines at the ticks. |
| `maxLabels` | `number` | `7` (`12` horizontal) | Category labels that fit. |
| `status` | `"ready" \| "loading" \| "empty" \| "error"` | `"ready"` | Data state. |
| `statusText` | `string` | — | Localized empty and error text, spoken while not ready. |
| `formatValue` | `(value: number, series: ChartSeries) => string` | Plain digits | Value text for ticks, labels, tooltip and speech. |
| `formatPoint` | `(index: number) => string` | Category and values | Spoken label of a category. |
| `selectedIndex` | `number \| null` | — | Controlled selection. |
| `defaultSelectedIndex` | `number \| null` | — | Initial uncontrolled selection. |
| `onSelectionChange` | `(index: number \| null, details: ChartSelectionDetails) => void` | — | Every selection change, with `source` and `reason`. |
| `interaction` | `"tap" \| "scrub" \| "none"` | `"tap"` | Touch behavior. |
| `animating` | `boolean` | `true` | Grow in and animate changes. Reduced motion always wins. |
| `styles` | `BarChartProps["styles"]` | — | Per-part style resolvers. |
| `api` | `Controller<BarChartActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |
| `children` | `ReactNode` | Plot, axis, legend | Custom anatomy. |

### Plot, Tooltip, Value and Status

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `BarChartPart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `ReactNode` | Part default | `Plot`: overlays; `Tooltip`: card content; `Value` and `Status`: a string. |

### XAxis, YAxis, ValueLabels and Legend

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `BarChartPart` | Matching part name | Overrides the style slot resolved from `styles`. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `selectBar` | `(index: number, source?: ActionSource) => ChangeStatus` | Selects a category. `unavailable` out of range, `requested` when controlled. |
| `clearSelection` | `(source?: ActionSource) => ChangeStatus` | Clears the selection. |
| `getState` | `() => BarChartSnapshot` | `selected`, `count`, `series` and `status`. |

## Styles

The resolver receives `tokens`, `variant`, `size` and `state` (`selected`, `status`, `series`). The host reads the grid color from `grid.style.borderColor`. Bar colors come from `series[].color` or `tokens.chart.series`.

```tsx
import { BarChart } from "nitro-blocks/bar-chart";

const days = ["Mon", "Tue", "Wed"];
const series = [{ key: "steps", label: "Steps", values: [6200, 8400, 7100] }];

<BarChart.Root
  label="Steps"
  categories={days}
  series={series}
  styles={{
    valueLabel: ({ tokens }) => ({ text: { color: tokens.colors.foreground } }),
    grid: ({ tokens }) => ({ style: { borderColor: tokens.colors.separator } }),
  }}
/>
```

Custom parts inside `BarChart.Root` resolve their styles with `useBarChartPart(props, "valueLabel")`.

## Accessibility

The plot is one adjustable accessibility element named `label`. It reads `summary` until a bar is selected; swiping up and down steps through the categories and reads each one's label and values (`reason: "accessibility"`). On iOS the chart also provides an `AXChartDescriptor` for Audio Graphs. On Android each category is a virtual TalkBack node. Axis and value labels are hidden from assistive tech.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `selectBar` | `{ index: number }` | Same as a tap on that category; `source` is `agent`. |
| `clearSelection` | none | Clears the selection. |

Role `image`. The value is the selected index or null and `options` lists every category's spoken label.
