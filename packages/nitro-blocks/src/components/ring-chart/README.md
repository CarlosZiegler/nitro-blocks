# RingChart

RingChart shows parts of a whole as a donut. Segments have rounded caps and a little space between them, sweep open from the top on first appearance and morph to new shares from what is on screen. Tap a segment or its legend row to select it: it thickens, the others dim, and the center shows its value and name. With a `total` larger than the sum, the rest of the track stays empty, which makes a progress ring; `variant="half"` draws a semicircle.

Use Gauge for one value in a range with no segments, and BarChart when the parts are many or need exact comparison.

## Anatomy

```tsx
import { RingChart } from "nitro-blocks/ring-chart";

const slices = [
  { key: "housing", label: "Housing", value: 1450 },
  { key: "food", label: "Food", value: 620 },
];

<RingChart.Root label="Budget" data={slices} totalLabel="Total">
  <RingChart.Ring>
    <RingChart.Center>
      <RingChart.Value />
      <RingChart.Caption />
    </RingChart.Center>
  </RingChart.Ring>
  <RingChart.Legend />
</RingChart.Root>
```

| Part | Description |
| --- | --- |
| `Root` | Computes the segments and shares, owns the selection and registers the agent entry. |
| `Ring` | The native ring. Its children are laid over the center and hidden from assistive tech. |
| `Center` | The column in the middle of the ring. |
| `Value` | The selected segment's value, or the total. |
| `Caption` | The selected segment's name, or `totalLabel`. |
| `Legend` | One pressable row per segment with its color, name and share. |

## Usage

```tsx
import { RingChart } from "nitro-blocks/ring-chart";

export function Budget() {
  return (
    <RingChart.Root
      label="Budget by category"
      totalLabel="Total"
      data={[
        { key: "housing", label: "Housing", value: 1450 },
        { key: "food", label: "Food", value: 620 },
        { key: "transport", label: "Transport", value: 310 },
      ]}
    />
  );
}
```

The center value counts up from zero while the ring sweeps open, and rolls digit by digit to each selected segment's value; under reduced motion it changes at once.

## Variants and sizes

`variant` is `ring` (default) or `half`. `size` is `sm` (112 points across, 10 thick), `md` (168, 16, default) or `lg` (220, 20). `thickness` overrides the ring width and `gap` the space between segments (3 points). Segment colors come from `data[].color` or `tokens.chart.series` in order.

## States

Values that are negative, missing or zero draw no segment. A `total` larger than the sum leaves the rest of the track empty, drawn in `chart.track`, and every share is a share of that total: 25 of 100 reads 25%.

## Controlled

Uncontrolled, use `defaultSelectedIndex`. Controlled, pass `selectedIndex` and update it in `onSelectionChange(index, details)`. `details.reason` is `tap` for the ring and legend, `accessibility` for VoiceOver steps and `action` for the controller and agents. `interaction="none"` turns touch off on the ring.

```tsx
import { useState } from "react";
import { RingChart, type RingSlice } from "nitro-blocks/ring-chart";

export function Spending({ slices }: { slices: RingSlice[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  return (
    <RingChart.Root label="Spending" data={slices} selectedIndex={selected} onSelectionChange={(index) => setSelected(index)} />
  );
}
```

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Accessible name. Required. |
| `summary` | `string` | — | Spoken before a segment is selected. Localized. |
| `data` | `readonly RingSlice[]` | — | `{ key, label, value, color? }` per segment. |
| `total` | `number` | Sum of values | A larger total leaves part of the track empty. |
| `variant` | `"ring" \| "half"` | `"ring"` | Full ring or semicircle. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Diameter and thickness. |
| `thickness` | `number` | From `size` | Ring width in points. |
| `gap` | `number` | `3` | Points between segments. |
| `totalLabel` | `string` | — | Center caption while nothing is selected. Localized. |
| `formatValue` | `(value: number) => string` | Plain digits | Value text in the center, the legend labels and speech. |
| `formatSegment` | `(index: number) => string` | Name, value and share | Spoken label of a segment. |
| `selectedIndex` | `number \| null` | — | Controlled selection. |
| `defaultSelectedIndex` | `number \| null` | — | Initial uncontrolled selection. |
| `onSelectionChange` | `(index: number \| null, details: ChartSelectionDetails) => void` | — | Every selection change, with `source` and `reason`. |
| `interaction` | `"tap" \| "none"` | `"tap"` | Touch on the ring. |
| `status` | `"ready" \| "loading" \| "empty" \| "error"` | `"ready"` | `loading` shows the track with a shimmer; `empty` and `error` show the track and `statusText` in the center. |
| `statusText` | `string` | — | Localized text for the empty and error states, and spoken while loading. |
| `animating` | `boolean` | `true` | Sweep in and animate changes. Reduced motion always wins. |
| `styles` | `RingChartProps["styles"]` | — | Per-part style resolvers. |
| `api` | `Controller<RingChartActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |
| `children` | `ReactNode` | Ring and legend | Custom anatomy. |

### Ring, Center, Value and Caption

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `RingChartPart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `ReactNode` | Part default | `Ring` and `Center`: content; `Value` and `Caption`: a string. |

### Legend

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `RingChartPart` | `"legend"` | Overrides the style slot resolved from `styles`. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `selectSegment` | `(index: number, source?: ActionSource) => ChangeStatus` | Selects a segment. |
| `clearSelection` | `(source?: ActionSource) => ChangeStatus` | Clears the selection. |
| `getState` | `() => RingChartSnapshot` | `selected`, `count` and `total`. |

## Styles

The resolver receives `tokens`, `variant`, `size` and `state` (`selected`, `count`). The host reads the track color from `ring.style.background`.

```tsx
import { RingChart } from "nitro-blocks/ring-chart";

const slices = [
  { key: "housing", label: "Housing", value: 1450 },
  { key: "food", label: "Food", value: 620 },
];

<RingChart.Root
  label="Budget"
  data={slices}
  styles={{
    ring: ({ tokens }) => ({ style: { background: tokens.colors.surfaceTertiary } }),
    value: ({ tokens }) => ({ text: { color: tokens.colors.accent } }),
  }}
/>
```

Custom parts inside `RingChart.Root` resolve their styles with `useRingChartPart(props, "caption")`.

## Accessibility

The ring is one adjustable accessibility element named `label`: it reads `summary`, and swiping up and down steps through the segments, reading each one's name, value and share. On iOS it provides an `AXChartDescriptor` for Audio Graphs; on Android each segment is a virtual TalkBack node. The center text is hidden. Each legend row is a button named with the segment's spoken label.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `selectSegment` | `{ index: number }` | Same as a tap on that segment; `source` is `agent`. |
| `clearSelection` | none | Clears the selection. |

Role `image`. The value is the selected index or null and `options` lists every segment by `key`.
