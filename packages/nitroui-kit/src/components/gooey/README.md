# Gooey

Gooey draws blobs that melt into each other. As an `indicator` it is a row of dots for a pager or an onboarding flow: when `index` changes, the selected segment stretches toward the next dot, merges with it like a drop of liquid and gathers there. As a `loader` three blobs orbit and merge while work is in progress. Use `Tabs` or `SegmentedControl` when the person picks the segment; Gooey only shows it.

The blobs are a signed-distance shader with a smooth union (Metal on iOS, AGSL on Android 13+), so they merge without the blur-and-threshold trick. The selection's two springs run natively; JavaScript only sets `index`. It stops off screen and in the background, slows down in Low Power Mode, Battery Saver or when the device is warm, and under Reduce Motion moves the selection without the stretch and keeps the loader still.

## Installation

Check the [installation guide](https://nitroui.zietec.dev/docs/installation/) for availability. For releases on npm, run the following commands.

```sh
bun add nitroui-kit nitro-ui-glass@0.6.1 nitro-links@0.6.1
bun run nitro-ui prepare
```

## Usage

```tsx
import { Gooey } from "nitroui-kit/gooey";

export function PagerDots({ page, pages }: { page: number; pages: number }) {
  return <Gooey.Root label="Page" count={pages} index={page} valueText={`Page ${page + 1} of ${pages}`} />;
}
```

## Anatomy

```tsx
import { Gooey } from "nitroui-kit/gooey";

<Gooey.Root label="Onboarding step" count={5} index={1} />
```

| Part | Description |
| --- | --- |
| `Root` | The accessibility element, sized for the dots or the loader. |
| `blobs` | The native drawing, filling the root. |

## Props

### Gooey.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | What the indicator tracks or the loader waits for. Required. |
| `variant` | `"indicator" \| "loader"` | `"indicator"` | Dots or merging blobs. |
| `count` | `number` | `3` | Indicator segments, 1 to 12. |
| `index` | `number` | `0` | Selected segment, 0-based; clamped into `count`. |
| `valueText` | `string` | `"2/5"` style | Spoken position. Pass a localized phrase. |
| `busyLabel` | `string` | — | Spoken while the loader runs. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Dot size or loader box. |
| `tone` | `"accent" \| "neutral" \| "spectrum"` | `"accent"` | Color source. |
| `colors` | `readonly ColorValue[]` | — | Selected color first, then the others. |
| `speed` | `number` | `1` | Clock multiplier for the loader. |
| `strength` | `number` | `1` | Opacity, 0 to 1. |
| `paused` | `boolean` | `false` | Holds the loader still. |
| `reducedMotion` | `boolean` | theme | `true` drops the stretch and stills the loader; `false` cannot override the theme. |
| `styles` | `GooeyProps["styles"]` | — | Per-part style resolvers for `root` and `blobs`. |
| `api` | `Controller<GooeyActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |

## Variants and sizes

`variant` is `indicator` (default) or `loader`. `size` is `sm`, `md` (default) or `lg`: dots of 6, 8 or 10 points, or a loader box of 24, 40 or 64 points. `count` is 1 to `GOOEY_MAX_COUNT` (12). `tone` is `accent` (default), `neutral` or `spectrum`; the indicator's other dots use the theme's chart `track` color. `colors` takes the selected color first and replaces every color when you pass two or more.

```tsx
import { Gooey } from "nitroui-kit/gooey";

<Gooey.Root label="Loading" busyLabel="Loading" variant="loader" size="lg" tone="spectrum" />
```

## States

The selection springs to `index` with a stiff head and a softer tail, so it stretches and then gathers (`motion.spring.snappy`). The loader's blobs run while motion is allowed. `paused` holds the loader still. Reduce Motion moves the selection at once and keeps the loader still.

Right to left, the first step sits at the right and the selection travels leftward; the native views read the layout direction.

## Controlled

`index` is controlled by the app, usually from a pager's page or a flow's step.

## Customization

`GooeyState` contains `variant`, `count: number`, `index: number`, `busy: boolean`, `animated: boolean`, `reducedMotion: boolean`. The resolver receives `tokens`, `variant`, `size` and `state`.

```tsx
import { Gooey } from "nitroui-kit/gooey";

<Gooey.Root label="Step" styles={{ root: ({ tokens }) => ({ layout: { marginVertical: tokens.spacing.sm } }) }} />
```

Custom parts inside `Gooey.Root` resolve their styles with `useGooeyPart(props, "root")`.


The loader fits the "assistant is typing" slot of a chat thread: render a `sm` loader in the pending bubble until the first token arrives.

## Controller API

```tsx
import { gooeyPrimitive } from "nitroui-kit/gooey";

const api = gooeyPrimitive.createApi();
api.current?.getState();
```

| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => GooeyState` | `variant`, `count`, `index`, `busy`, `animated` and `reducedMotion`. |

## Agent API

Read-only. The indicator has role `text`, the value is the spoken position and the range is `0` to `count - 1`; the loader has role `status` and the state `{ busy: true }`.

## Accessibility

The indicator is one text element named by `label` whose value is `valueText` (default a language-neutral "2/5"). The loader is busy and speaks `busyLabel`. Neither takes touches, so a pager keeps its own swipe and its own adjustable semantics.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Drawing | Metal signed-distance shader with a smooth union, on `CADisplayLink` up to 60 Hz while something moves; the indicator draws one frame and pauses once settled. | AGSL `RuntimeShader` (Android 13+). Android 12 and older draw plain dots and a capsule without the merge. |
| Pausing | No frames off screen, hidden or in the background; 30 Hz in Low Power Mode or a serious thermal state; still when critical. | No frames detached, hidden or off screen; 30 Hz in Battery Saver or a severe thermal status; still when critical. |

Inspired by [libraries.dev](https://libraries.dev/gooey).

## Related

- [Carousel](../carousel/README.md)
- [GenerationLoader](../generation-loader/README.md)
- [Progress](../progress/README.md)
