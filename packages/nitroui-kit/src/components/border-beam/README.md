# BorderBeam

BorderBeam sends a soft glow along the border of the content it wraps: a card that is summarizing, a composer waiting for an answer, a button that is working. It says "something is happening here" without a spinner or a layout change. Use `Progress` when the person needs to know how far along the work is, and `Skeleton` while content has not loaded.

The beam is a native shader (Metal on iOS, AGSL on Android 13+) that follows any corner radius. Its clock runs on the display link, so JavaScript does no work per frame. It stops while it is off screen or the app is in the background, slows down in Low Power Mode, Battery Saver or when the device is warm, and holds still under Reduce Motion.

## Installation

Check the [installation guide](https://nitroui.zietec.dev/docs/installation/) for availability. For releases on npm, run the following commands.

```sh
bun add nitroui-kit nitro-ui-glass@0.6.1 nitro-links@0.6.1
bun run nitro-ui prepare
```

## Usage

```tsx
import { Text, View } from "nitro-ui-renderer";
import { BorderBeam } from "nitroui-kit/border-beam";
import { useTheme } from "nitroui-kit/theme";

export function SummarizingCard() {
  const { tokens } = useTheme();
  return (
    <BorderBeam.Root>
      <View layout={{ padding: tokens.spacing.lg }} style={{ background: tokens.colors.surface, cornerRadius: tokens.radius.card }}>
        <Text>Summarizing your notes</Text>
      </View>
    </BorderBeam.Root>
  );
}
```

Pass `radius` when the content's corners are not `radius.card`, e.g. `tokens.radius.full` for a pill-shaped input.

## Anatomy

```tsx
import { BorderBeam } from "nitroui-kit/border-beam";

<BorderBeam.Root size="md">
  {/* the card, input or button the beam travels around */}
</BorderBeam.Root>
```

| Part | Description |
| --- | --- |
| `Root` | Wraps the content and lays out exactly like it. |
| `beam` | The native glow above the content. It extends a few points past the edge so the glow can spread, and it never takes touches. |

## Props

### BorderBeam.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `active` | `boolean` | — | Shows the beam (controlled). |
| `defaultActive` | `boolean` | `true` | Initial `active` when uncontrolled. |
| `onActiveChange` | `(active: boolean, details: ActionDetails) => void` | — | Called before the controller changes `active`; `preventDefault()` declines. |
| `tone` | `"accent" \| "neutral" \| "spectrum"` | `"accent"` | Color source. |
| `colors` | `readonly ColorValue[]` | — | One to four colors along the beam, head first. Overrides `tone`. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Line width, beam length and glow bleed (see `borderBeamMetrics`). |
| `radius` | `number` | `radius.card` | Corner radius of the content the beam follows. |
| `speed` | `number` | `1` | Clock multiplier; 1 is one lap every four seconds. |
| `strength` | `number` | `1` | Opacity, 0 to 1. |
| `paused` | `boolean` | `false` | Holds the beam still without hiding it. |
| `reducedMotion` | `boolean` | theme | `true` holds the beam still; `false` cannot override the theme. |
| `styles` | `BorderBeamProps["styles"]` | — | Per-part style resolvers for `root` and `beam`. |
| `api` | `Controller<BorderBeamActions>` | — | Attached controller. |
| `label` | `string` | — | Name for the agent registry only; screen readers never hear the beam. |
| `agentId` | `string` | — | Registers a read-only agent entry. Without it the beam stays out of the registry. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |
| `children` | `ReactNode` | — | The content the beam travels around. |

`borderBeamMetrics` holds the line width, length and bleed of each size.

## Variants and sizes

`size` is `sm` (inputs and chips), `md` (cards, the default) or `lg` (hero surfaces): each is longer, thicker and spreads further. `tone` picks the colors: `accent` (default), `neutral` or `spectrum`, four hues from the theme's data palette. `colors` takes one to four colors of your own, head first, and wins over `tone`. `speed` multiplies the pace; at 1 the beam takes four seconds per lap. `strength` sets its opacity.

```tsx
import { BorderBeam } from "nitroui-kit/border-beam";

<>
  <BorderBeam.Root size="sm" radius={22} tone="spectrum" />
  <BorderBeam.Root size="lg" speed={0.7} strength={0.8} />
</>
```

## States

`active` shows the beam; turning it off fades the beam out over `motion.duration.normal` instead of stopping it mid-lap, and turning it on fades it back in. `paused` keeps a visible beam where it is. Reduce Motion (or `reducedMotion`) shows a still beam; a local `false` cannot restart motion the system or the theme reduced.

## Controlled

`active` is controlled when you pass it and uncontrolled with `defaultActive` (default `true`). The controller's `setActive` asks the owner through `onActiveChange`, which can decline with `details.preventDefault()`.

```tsx
import { useState } from "react";
import { BorderBeam, borderBeamPrimitive } from "nitroui-kit/border-beam";

export function Composer() {
  const [api] = useState(() => borderBeamPrimitive.createApi());
  const [active, setActive] = useState(true);
  // `api.current?.setActive(false)` asks this owner, which accepts by re-rendering.
  return <BorderBeam.Root api={api} active={active} onActiveChange={(next) => setActive(next)} />;
}
```

## Customization

`BorderBeamState` contains `active: boolean`, `animated: boolean`, `reducedMotion: boolean`. The resolver receives `tokens`, `variant` (the tone), `size` and `state`.

```tsx
import { BorderBeam } from "nitroui-kit/border-beam";

<BorderBeam.Root styles={{ root: ({ tokens, state }) => ({ style: { background: state.active ? tokens.colors.surface : undefined } }) }} />
```

Custom parts inside `BorderBeam.Root` resolve their styles with `useBorderBeamPart(props, "root")`.


Wrap the composer while the assistant answers, and turn the beam off when the reply has streamed in. The chat family stays unaware of the effect:

```tsx
import type { ReactNode } from "react";
import { BorderBeam } from "nitroui-kit/border-beam";
import { useTheme } from "nitroui-kit/theme";

export function AnsweringComposer({ answering, composer }: { answering: boolean; composer: ReactNode }) {
  const { tokens } = useTheme();
  return (
    <BorderBeam.Root active={answering} size="sm" tone="spectrum" radius={tokens.radius.full}>
      {composer}
    </BorderBeam.Root>
  );
}
```

## Controller API

```tsx
import { borderBeamPrimitive } from "nitroui-kit/border-beam";

const api = borderBeamPrimitive.createApi();
api.current?.setActive(false);
```

| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => BorderBeamState` | `active`, `animated` and `reducedMotion`. |
| `setActive` | `(active: boolean, source?: ActionSource) => ChangeStatus` | `accepted`, `requested` while a controlled owner re-renders, or `refused`. |

## Agent API

Read-only, and only with `agentId`. Role `status`, the name is `label`, and the state is `{ busy: active }`.

## Accessibility

The beam is decorative: it is not an accessibility element and never takes a touch, so the content keeps its own name, role and actions. Do not rely on the beam alone to say that work is in progress; pair it with text or a busy state on the content. Reduce Motion keeps the beam still.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Drawing | Metal fragment shader on a `CAMetalLayer`, driven by `CADisplayLink` at up to 60 Hz. The shader library compiles once, off the main thread. | AGSL `RuntimeShader` on the hardware canvas (Android 13+), driven by the `Choreographer`. Android 12 and older draw a sweep-gradient stroke on a Canvas. |
| Pausing | Off screen, hidden, no window or app in the background: no frames. Low Power Mode or a serious thermal state: 30 Hz. Critical thermal state: still. | Detached, window hidden or off screen: no frames. Battery Saver or a severe thermal status: 30 Hz. Critical: still. |

Inspired by [libraries.dev](https://libraries.dev/beam).

## Related

- [LiquidMetal](../liquid-metal/README.md)
- [Progress](../progress/README.md)
- [Skeleton](../skeleton/README.md)
