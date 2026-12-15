# LiveLine

LiveLine draws values as they stream in: a price, a heart rate, a request rate. The line scrolls with the clock, not with each value, so it moves at the same steady speed whether values arrive every 50 ms or after a pause of several seconds. Each value sits at its own time, and the line always ends at the head: the current time and a value that eases toward the newest one. The dot, its pulse ring, the momentum arrows and the badge are drawn at that head in the same frame as the line, so the dot never lags behind the line or runs ahead of it.

One native clock does all of this, at up to 120 Hz on ProMotion displays, with no JavaScript per frame. The window, the eased value and the value domain are computed once per frame by the shared C++ core, identically on iOS and Android. Pass a `stream` from `useLiveStream` for fast or large windows (up to 10,000 values per series); `buffer` from `useLiveLine` still works and sends only the values that are new. Use LineChart for history people scrub through.

## Usage

```tsx
import { LiveLine, useLiveStream } from "nitro-blocks/live-line";

export function Price() {
  const stream = useLiveStream(120, [182.4, 183.1, 182.8]);
  return <LiveLine.Root label="Price" stream={stream} window={30} />;
}
```

## Anatomy

| Part | Description |
| --- | --- |
| `Root` | Holds the window, connects the stream and registers the agent entry. |
| `Plot` | The native host: the line, the dot and everything drawn around it. |
| `Value` | The newest value as rolling text. |
| `Windows` | Buttons that switch the time window, from `windows`. |

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Accessible name. Required. |
| `stream` | `LiveStream` | — | Values pushed straight to the native chart, from `useLiveStream`. |
| `buffer` | `LiveBuffer` | — | The window from `useLiveLine` or `createLiveLineBuffer`; only new values are sent. |
| `interval` | `number` | `1` | Seconds between the values a buffer starts with; sets the default window. |
| `window` | `number` | — | Seconds of history on screen, controlled. |
| `defaultWindow` | `number` | Capacity × `interval` | The first window when it is not controlled. |
| `windows` | `{ label, seconds }[]` | — | Buttons that switch the window. Labels localized. |
| `windowsLabel` | `string` | `label` | Accessible name of the buttons. Localized. |
| `onWindowChange` | `(seconds, details) => void` | — | A window button or an agent switched the window. |
| `smoothing` | `number` | `0.08` | How fast the head follows a new value, per 60 Hz frame. |
| `variant` | `"line" \| "area"` | `"area"` | Fill under the line. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Height 64, 120 or 200. |
| `height` | `number` | — | Height in points, instead of `size`. |
| `tone` | `"accent" \| "momentum"` | `"accent"` | `momentum` crossfades the line, badge and value with the trend. |
| `summary` | `string` | The newest value | What VoiceOver and TalkBack read. Localized. |
| `formatValue` | `(value: number) => string` | Plain digits | Text of the value, the badge and the scrub label. |
| `formatTime` | `(seconds: number) => string` | Local `HH:MM:SS` | Time in the scrub label. |
| `showGrid` | `boolean` | `true` | Guide lines that glide with the domain. |
| `dot` | `boolean` | `true` | The dot at the head. |
| `pulse` | `boolean` | `true` | A ring from the dot every 1.5 s. None under reduced motion. |
| `momentum` | `boolean \| "up" \| "down" \| "flat"` | `false` | Arrows in the trend's direction. |
| `momentumColor` | `("badge" \| "line" \| "value")[]` | `["badge"]` | Parts that take the rising or falling color. |
| `badge` | `boolean \| { variant, tail }` | On for `md` and `lg` | The value pill that follows the dot. |
| `valueGuide` | `boolean` | With the badge | Dashed line at the current value. |
| `reference` | `{ value, label? }` | — | A labeled horizontal line. |
| `exaggerate` | `boolean` | `false` | A tight value range. |
| `loading` | `boolean` | `false` | A breathing placeholder until data arrives. |
| `emptyText` | `string` | — | Text in the gap of the empty line. Localized. |
| `paused` | `boolean` | `false` | Stops the scroll; catches up on resume. |
| `scrub` | `boolean` | `true` | Touch and drag to read a moment. |
| `onScrub` | `(point \| null) => void` | — | The time and value under the finger. |
| `series` | `{ label, color? }[]` | — | Names and colors of several series. |
| `hiddenSeries` | `number[]` | — | Series to hide. |
| `fadeEdge` | `boolean` | `true` | Fades the oldest edge of the line out over 40 points. |
| `animating` | `boolean` | `true` | Ease the head and the domain. Reduced motion always wins. |
| `styles` | `LiveLineProps["styles"]` | — | Per-part style resolvers. |
| `api` | `Controller<LiveLineActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `hostRef` | `Ref<NativeChartView>` | — | The native host, for benchmarks and tests (`nitro-blocks/chart-benchmark`). |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |
| `children` | `ReactNode` | `Windows` and `Plot` | Custom anatomy. |

### Plot

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `LiveLinePart` | `"plot"` | Overrides the style slot resolved from `styles`. |

### Windows

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `LiveLinePart` | `"windows"` | Overrides the style slot resolved from `styles`. |

### Value

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `LiveLinePart` | `"value"` | Overrides the style slot resolved from `styles`. |
| `children` | `string` | The newest value | Text override. |

## Variants and sizes

`variant` is `area` (default, with a fading fill) or `line`. `size` sets the height (`sm` 64, `md` 120, `lg` 200) or pass `height`. `tone` is `accent` or `momentum`. `showGrid` draws three faint guide lines and `pulse` the ring around the newest value. `exaggerate` fits the value range tightly so small moves are visible. `smoothing` (0.08 by default) sets how fast the head follows a new value; small moves get faster, so they settle in about ten frames while a jump across the whole range glides.

## States

`loading` shows a breathing wave that morphs into the line when data arrives. Without data, the line is faint with a gap around `emptyText`. Non-finite values are ignored.

## Controlled

```tsx
import { useEffect } from "react";
import { LiveLine, useLiveStream } from "nitro-blocks/live-line";

export function Ticker({ subscribe }: { subscribe: (listener: (price: number, time: number) => void) => () => void }) {
  const stream = useLiveStream(1200);
  useEffect(() => subscribe((price, time) => stream.pushAt(time, price)), [subscribe, stream]);
  return (
    <LiveLine.Root
      label="Price"
      stream={stream}
      windows={[
        { label: "1m", seconds: 60 },
        { label: "5m", seconds: 300 },
      ]}
      momentum
      formatValue={(value) => `$${value.toFixed(2)}`}
    />
  );
}
```

`push(...values)` stamps each value with the time it arrives; a batch spreads over the time since the previous value. `pushAt(time, value)` and `pushManyAt(times, values)` take the producer's own times, in seconds since the Unix epoch (`Date.now() / 1000`). `useLiveStream(capacity, initial, { series, interval })` keeps one stream per component and `createLiveStream({ capacity, initial, series, interval, readoutInterval })` makes one outside React. `interval` spaces the `initial` and `reset` values, which end now. `snapshot()` returns the newest value, the trend and the count; `LiveLine.Value` and the momentum color follow it at most every `readoutInterval` milliseconds (100 by default).

`useLiveLine(capacity, initial)` returns `{ buffer, push }` for small windows kept in React; `createLiveLineBuffer(capacity)` and `pushLive(buffer, value)` do the same outside React.

### Window

`window` is the seconds of history left of the head; without it, the window is the capacity times `interval`. Pass `windows` to show buttons and `onWindowChange` to hear about a switch, or control it with `window`. Switching eases over 750 ms. `paused` stops the scroll while values keep arriving; on resume the line catches up with an eased speed-up instead of a jump.

### Momentum, badge and guides

`momentum` shows two chevrons beside the dot that run in the direction the value is moving. The trend compares the last 5 of the newest 20 values against their range, so noise does not flip it. Pass `"up"`, `"down"` or `"flat"` to set it yourself. The old direction fades out before the new one fades in. `momentumColor` lists the parts that crossfade to the rising or falling color: the `badge` (default), the `line` and the `value`. `tone="momentum"` colors all three.

The badge is a pill right of the dot with a tail pointing at it; it eases toward the head and is on by default for `md` and `lg` lines. `badge={{ variant: "minimal" }}` draws a quiet outlined pill. `valueGuide` draws a dashed line at the current value, and `reference={{ value, label }}` a labeled line such as a previous close.

### Scrub

Touch and drag to read a moment: a crosshair, a dot on the line and a label with the value and the time follow the finger natively, while the live dot dims and the newer part of the line fades. `onScrub` receives `{ time, value }` up to 30 times a second and `null` on release. `formatTime` formats the label's time (local `HH:MM:SS` by default). `scrub={false}` turns it off.

### Several series

Create the stream with `{ series: 3 }`, push to each with `pushTo(series, ...values)` or `pushAt(time, value, series)`, and name them with `series`. Each line gets its own dot. The badge, arrows and fill are off. `hiddenSeries` fades lines out and back in and fits the scale to the visible lines.

## Styles

The resolver receives `tokens`, `variant`, `size` and `state` (`latest`, `momentum`, `count`, `valueTinted`). The host reads the line color from `plot.style.borderColor`, the guide color from `grid.style.borderColor`, the badge color from `badge.style.borderColor` and the reference color from `reference.style.borderColor`.

```tsx
import { LiveLine, useLiveStream } from "nitro-blocks/live-line";

export function Requests() {
  const stream = useLiveStream(300);
  return (
    <LiveLine.Root
      label="Requests"
      stream={stream}
      styles={{ plot: ({ tokens }) => ({ style: { borderColor: tokens.colors.warning } }) }}
    />
  );
}
```

Custom parts inside `LiveLine.Root` resolve their styles with `useLiveLinePart(props, "value")`.

## Controller API

```tsx
import { liveLinePrimitive } from "nitro-blocks/live-line";

const api = liveLinePrimitive.createApi();
api.current?.getState();
api.current?.setWindow(60);
```


| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => LiveLineState` | `latest`, `momentum` (-1, 0 or 1), `count` and `valueTinted`. |
| `setWindow` | `(seconds: number) => ChangeStatus` | Switches the window as a button does; `onWindowChange` can refuse it. |

## Agent API

Role `image`. The value is the newest number and the text is the summary. Announce important changes with `announce()` from `nitro-blocks/semantics`.

| Action | Arguments | Result |
| --- | --- | --- |
| `setWindow` | `{ seconds: number }` | Selects one of the configured windows. |

## Accessibility

The line is one element named by `label` that reads `summary` (by default the newest value). Swiping up and down steps through `LIVE_ACCESSIBILITY_BINS` (24) ranges of the window, oldest first; each reads its lowest and highest value through `formatValue`, and the labels refresh once a second as values arrive. On iOS the Audio Graph plays the mean of each range; on Android each range is a TalkBack node. The window buttons are a segmented control named `windowsLabel`. `Value` is hidden from assistive tech. With reduced motion the head and the domain land at once, the window switches at once and the pulse stops; the scroll continues, because it carries the time.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Clock | A `CADisplayLink` at up to 120 Hz while the head, the domain, the arrows or the ring move, 60 Hz for the scroll alone. It stops off screen and while paused and settled. | A `Choreographer` frame callback with the same rules. |
| Tip | One core step per frame; the line's path ends at the head the core returns, and the dot, ring, arrows and badge are placed at it in the same transaction with implicit animations off. | The same step; the line and everything at the tip are drawn from it in one `onDraw`. |
| A11y | `AXChartDescriptor` with the visible window; the Audio Graph plays the mean of each accessibility bin. | Each accessibility bin is a TalkBack node with its lowest and highest value. |
| Verification | The harness reads the line and dot from the presentation layers and checks their distance is at most 0.5 physical pixels on every frame. | The probe records the path end and the dot center each `onDraw`; the same assertion. |

## Credits

LiveLine follows the design and behaviour of [Liveline](https://github.com/benjitaylor/liveline) by Benji Taylor (MIT, Copyright (c) 2025-2026 Benji Taylor). Its licence is in `LICENSE.liveline` next to the component and ships with the registry item and the npm package.
