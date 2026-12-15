# Timeline

A vertical event log or a horizontal milestone tracker. Each step has a time, a title, a description and a status: done, current, upcoming or failed. The current step pulses. A connector fills and the check pops when a step becomes done.

## Installation

See the [installation guide](https://nitroui.zietec.dev/docs/installation/) to add the kit to your app.

## Anatomy

```tsx
import { Timeline } from "nitro-blocks/timeline";

<Timeline.Root label="Delivery" items={[
  { id: "placed", title: "Placed", time: "9:02 am", status: "done" },
  { id: "packed", title: "Packed", time: "11:40 am", status: "done" },
  { id: "delivery", title: "Out for delivery", time: "2:14 pm", status: "current" },
]}>
  <Timeline.Item id="placed" title="Placed" time="9:02 am" status="done">
    <Timeline.Indicator />
    <Timeline.Connector />
    <Timeline.Title />
    <Timeline.Time />
    <Timeline.Description />
    <Timeline.Icon />
  </Timeline.Item>
</Timeline.Root>
```

| Part | Description |
| --- | --- |
| `Timeline.Root` | The log, the agent snapshot and the `complete` action. |
| `Timeline.Item` | One step. Its spoken label includes the title and the description. |
| `Timeline.Indicator` | Done check, failed cross, current dot or upcoming ring. |
| `Timeline.Connector` | The line leaving this step. It fills when the step is done. The last step has none. |
| `Timeline.Title` | Step title. |
| `Timeline.Description` | Secondary line. |
| `Timeline.Time` | Caller-formatted time, such as "2:14 pm". |
| `Timeline.Icon` | Optional SF Symbol. Done and failed draw their own marks when this is omitted. |

Passing `items` renders that anatomy. `Item` children are used when `items` is omitted. When both are set, `items` wins.

## Usage

```tsx
import { Timeline } from "nitro-blocks/timeline";

export function DeliveryTimeline() {
  return (
    <Timeline.Root
      label="Delivery"
      items={[
        { id: "placed", title: "Placed", status: "done", time: "9:02 am" },
        { id: "delivery", title: "Out for delivery", status: "current", time: "2:14 pm" },
        { id: "arriving", title: "Arriving", status: "upcoming" },
      ]}
    />
  );
}
```

`orientation` `"horizontal"` lays the same steps out as a milestone row.

## Variants and sizes

`orientation` is `vertical` (default) or `horizontal`. There is one size. The type uses the theme's text styles.

## States

`done` draws a check. `failed` draws a cross in the danger color and does not pulse. `current` draws a filled dot and a pulse. `upcoming` draws a hollow dot. The pulse is off when Reduce Motion is on. A step that mounts already done does not pop. A later completion springs the check and grows the connector from a short stub to full length.

## Controlled

The parent owns `items`. `complete` asks `onComplete` and does not mutate the array. Update the completed step to `done` in that callback. An unknown id, or a timeline with no `onComplete`, is unavailable. A step that is already done is accepted and does not call back.

```tsx
import { useState } from "react";
import { Timeline, timelinePrimitive, type TimelineItem } from "nitro-blocks/timeline";

const initial: TimelineItem[] = [
  { id: "delivery", title: "Out for delivery", status: "current", time: "2:14 pm" },
  { id: "arriving", title: "Arriving", status: "upcoming" },
];

const api = timelinePrimitive.createApi();

export function ControlledExample() {
  const [items, setItems] = useState(initial);
  return (
    <Timeline.Root
      label="Delivery"
      api={api}
      items={items}
      onComplete={(id) => {
        setItems((current) => current.map((step) => (step.id === id ? { ...step, status: "done" } : step)));
      }}
    />
  );
}
```

The sample imports `timelinePrimitive` and `TimelineItem` from `nitro-blocks/timeline`.

## Props

### `Timeline.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Spoken name of the log and the agent name. |
| `orientation` | `"vertical" \| "horizontal"` | `"vertical"` | Event log or milestone row. |
| `items` | `readonly TimelineItem[]` | `undefined` | Steps to render. Wins over `Item` children. |
| `locale` | `"en" \| "de" \| "pt-BR" \| "fr"` | `"en"` | Copy for the step sentence. |
| `labels` | `TimelineLabels` | From `locale` | Replaces the built-in copy. |
| `onComplete` | `(id: string, details: ActionDetails) => void` | `undefined` | Called when a step that is not done is completed. |
| `styles` | `TimelineStyles` | `undefined` | Per-part style overrides. |
| `api` | `Controller<TimelineActions>` | `undefined` | Controller from `timelinePrimitive.createApi()`. |
| `agentId` | `string` | `undefined` | Stable identity when the log is recycled. |
| `layout` | `SharedViewProps["layout"]` | `undefined` | Layout merged onto the log. |
| `children` | `ReactNode` | The default anatomy when `items` is set | `Item` elements when `items` is omitted. |

### `Timeline.Item`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `TimelinePart` | `"item"` | Style slot for this step. |
| `id` | `string` | — | Stable key passed to `complete`. |
| `title` | `string` | — | Visible title and agent option name. |
| `description` | `string` | `undefined` | Secondary line. |
| `time` | `string` | `undefined` | Already formatted. Appended to the spoken label. |
| `icon` | `string` | `undefined` | SF Symbol. Replaces the status mark. |
| `status` | `"done" \| "current" \| "upcoming" \| "failed"` | — | Draws the mark and the connector. |
| `children` | `ReactNode` | `undefined` | Extra content under the title. Interactive children stay reachable. |

### `Timeline.Indicator`, `Timeline.Connector`, `Timeline.Title`, `Timeline.Description`, `Timeline.Time`, `Timeline.Icon`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `TimelinePart` | The matching part | Style slot. |
| `children` | `ReactNode` | From the item | Visible override. |

## Controller API

```tsx
import { Timeline, timelinePrimitive } from "nitro-blocks/timeline";

const api = timelinePrimitive.createApi();
<Timeline.Root label="Delivery" api={api} items={[{ id: "delivery", title: "Out for delivery", status: "current" }]} onComplete={() => {}} />;
api.current?.complete("delivery", "user");
```

| Action | Signature | Result |
| --- | --- | --- |
| `complete` | `(id: string, source?: ActionSource) => ActionStatus` | Asks `onComplete` to mark `id` done. `"unavailable"` for an unknown id or a missing callback. Already-done steps are `"accepted"` and stay quiet. |

A user completion that the owner accepts plays a success haptic. Agent and API completions stay quiet.

## Styles

Resolvers receive `{ tokens, variant, size, state }`. `variant` is the orientation, `size` is `"md"`, and `state` is `{ orientation, current }` where `current` is the agent value.

Custom parts inside `Timeline.Root` resolve styles with `useTimelinePart(props, "title")`.

Set app-wide defaults with `createTheme({ components: { timeline: { parts: { /* … */ } } } })`.

## Accessibility

Each step is one element. The label is the localized sentence plus the state, the title, the description and the time, for example "Step 3 of 5, completed, Packed, Left the hub, 2:14 pm". German, Brazilian Portuguese and French use the same shape. The visible title, description, time and marks are hidden from a second stop. Extra children stay reachable. The pulse is decorative.

## Agent API

The value is the current step id, otherwise a failed step id, otherwise the done ids joined by a comma. Options list every step.

| Action | Arguments | Notes |
| --- | --- | --- |
| `complete` | `string` (step id) | Runs `onComplete` when the step is not done. |

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Implementation | The check uses the bouncy spring. The connector scales on its axis with the state-change duration. The pulse is a repeating layer animation and stops when Reduce Motion is on. | The same renderer views and a native scale animator for the pulse. |

The connector scales from its center. There is no anchor on the view, so a long connector grows both ways. The pulse is a sibling of the icon and does not scale the glyph.

## Related

- [`Progress`](../progress/README.md)
- [`ListGroup`](../list-row/README.md)
