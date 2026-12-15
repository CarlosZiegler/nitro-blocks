# GenerationLoader

GenerationLoader stands in for an image while a model generates it: a churning mosaic of colored cells over a blur. When the result arrives and `status` becomes `complete`, the mosaic dissolves cell by cell, diagonally with some randomness, while the blur clears, revealing the image underneath. Use `Skeleton` for content that is merely loading, and `Progress` when you know how far along the work is.

The mosaic is a native shader (Metal on iOS, AGSL on Android 13+); the blur is a system material on iOS and a `RenderEffect` on Android 12+. Both run without JavaScript per frame. The loader stops off screen and in the background, slows down in Low Power Mode, Battery Saver or when the device is warm, and under Reduce Motion keeps the mosaic still and shows the result at once.

## Installation

Check the [installation guide](https://nitroui.zietec.dev/docs/installation/) for availability. For releases on npm, run the following commands.

```sh
bun add nitroui-kit nitro-ui-glass@0.6.1 nitro-links@0.6.1
bun run nitro-ui prepare
```

## Usage

```tsx
import { Image, type ImageProps } from "nitro-ui-renderer";
import { GenerationLoader } from "nitroui-kit/generation-loader";

export function GeneratedImage({ image, prompt }: { image?: ImageProps["image"]; prompt: string }) {
  return (
    <GenerationLoader.Root label={prompt} busyLabel="Generating" status={image ? "complete" : "generating"} layout={{ aspectRatio: 1 }}>
      {image ? <Image image={image} resizeMode="cover" layout={{ flex: 1 }} /> : null}
    </GenerationLoader.Root>
  );
}
```

The image may mount while the status is still `generating` (for example while it decodes); it stays hidden under the mosaic and the blur until you switch to `complete`.

## Anatomy

```tsx
import { GenerationLoader } from "nitroui-kit/generation-loader";

<GenerationLoader.Root label="A calm lake at dawn" status="generating">
  {/* the generated image, once you have it */}
</GenerationLoader.Root>
```

| Part | Description |
| --- | --- |
| `Root` | The image element, clipped to `radius`, with the surface color behind. |
| `content` | The native host: your children, the blur and the mosaic above them. |

## Props

### GenerationLoader.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | What is being made, e.g. the prompt. Required. |
| `busyLabel` | `string` | — | Spoken while generating. |
| `status` | `"generating" \| "complete"` | `"generating"` | Churn, or dissolve into the content. |
| `revealDuration` | `number` | `1.1` | Seconds the dissolve takes. |
| `cellSize` | `number` | `8` | Layout points per mosaic cell (dp on Android), from 4 to 32. |
| `tone` | `"accent" \| "neutral" \| "spectrum"` | `"spectrum"` | Color source. |
| `colors` | `readonly ColorValue[]` | — | One to four mosaic colors. Overrides `tone`. |
| `speed` | `number` | `1` | Clock multiplier for the churn. |
| `strength` | `number` | `1` | Opacity of the mosaic, 0 to 1. |
| `paused` | `boolean` | `false` | Holds the mosaic still. |
| `reducedMotion` | `boolean` | theme | `true` keeps the mosaic still and reveals at once; `false` cannot override the theme. |
| `radius` | `number` | `radius.card` | Corner radius of the frame. |
| `styles` | `GenerationLoaderProps["styles"]` | — | Per-part style resolvers for `root` and `content`. |
| `api` | `Controller<GenerationLoaderActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |
| `children` | `ReactNode` | — | The result, usually an image. |

## Variants and sizes

There is one size, `content`: the loader takes the root's layout, usually the image's aspect ratio. `cellSize` sets the mosaic cell in points (4 to 32, default 8). `tone` is `spectrum` (default), `accent` or `neutral`; `colors` takes one to four colors. `speed` sets how fast the mosaic churns and `strength` its opacity. `radius` defaults to `radius.card`.

## States

`generating` churns the mosaic. `complete` dissolves it over `revealDuration` seconds (default `GENERATION_REVEAL_SECONDS`, 1.1) and stops the clock once it has gone. Switching back to `generating` covers the content again at once, ready for the next run. `paused` holds the mosaic still. Reduce Motion (or `reducedMotion`) keeps the mosaic still and reveals the result without the dissolve.

## Controlled

`status` is controlled by the app; it is the only source of truth for when the result is ready.

## Customization

`GenerationLoaderState` contains `status`, `busy: boolean`, `animated: boolean`, `reducedMotion: boolean`. The resolver receives `tokens`, `variant` (the tone), `size` (`"content"`) and `state`.

```tsx
import { GenerationLoader } from "nitroui-kit/generation-loader";

<GenerationLoader.Root label="Lake" styles={{ root: ({ tokens }) => ({ style: { background: tokens.colors.surfaceTertiary } }) }} />
```

Custom parts inside `GenerationLoader.Root` resolve their styles with `useGenerationLoaderPart(props, "content")`.


In a chat message that asks for an image, render the loader inside the assistant's bubble and switch it to `complete` when the attachment arrives; the chat family only renders the bubble.

## Controller API

```tsx
import { generationLoaderPrimitive } from "nitroui-kit/generation-loader";

const api = generationLoaderPrimitive.createApi();
api.current?.getState();
```

| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => GenerationLoaderState` | `status`, `busy`, `animated` and `reducedMotion`. |

## Agent API

Read-only. Role `image`, the name is `label`, the value is `status`, and the state is `{ busy }`.

## Accessibility

The root is one image element named by `label`. While generating it is busy and speaks `busyLabel`; when the status changes to `complete` it is no longer busy. The mosaic is not an element. Pass a localized `label` that describes the image (the prompt is a good start).

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Drawing | Metal mosaic above the children and a `UIVisualEffectView` blur whose effect animates away over the reveal. | AGSL mosaic (Android 13+) above the children and a `RenderEffect` blur on each child (Android 12+) that eases to none. Android 11 and older draw the cells on a Canvas without the blur. |
| Pausing | The clock stops once the mosaic has dissolved; no frames off screen, hidden or in the background; 30 Hz in Low Power Mode or a serious thermal state. | Same rules with the `Choreographer`; 30 Hz in Battery Saver or a severe thermal status. |

Inspired by [libraries.dev](https://libraries.dev/image).

## Related

- [ThinkingOrb](../thinking-orb/README.md)
- [Gooey](../gooey/README.md)
- [Skeleton](../skeleton/README.md)
