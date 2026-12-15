# ScrollShadow

ScrollShadow is a scroll view whose edges fade while more content waits behind them: a long list in a card, a row of chips that scrolls sideways. The fade is a native gradient mask that follows the scroll position on the UI thread, so scrolling never reaches JavaScript.

Use a plain NitroUI `ScrollView` for full-screen scrolling, where the screen edges already show that content continues.

## Anatomy

| Part | Description |
| --- | --- |
| `root` | The native fade host (`KitScrollShadow`) that wraps the scroll view and masks its edges. |
| `content` | The scroll view's content container: a column, or a row when horizontal. |

`ScrollShadow.Root` is the same component as `ScrollShadow`.

## Usage

```tsx
import { ScrollShadow } from "nitro-blocks/scroll-shadow";
import { Text } from "nitro-blocks/text";

export function ScrollShadowExample() {
  return (
    <ScrollShadow layout={{ height: 240 }}>
      <Text>Long content that scrolls.</Text>
    </ScrollShadow>
  );
}
```

A vertical ScrollShadow needs a bounded height (`height`, or `flexGrow` inside a bounded parent). A horizontal one takes its content's height.

## Variants and sizes

`orientation` is `vertical` (default) or `horizontal`. `size` is the fade length in points (default 24). Zero disables the fade.

| Visibility | Behavior |
| --- | --- |
| `auto` | An edge fades only while content hides behind it, ramping in over `size` points as you scroll. The default. |
| `always` | Both edges always fade. |
| `never` | No fade; a plain scroll view. |

```tsx
import { Chip } from "nitro-blocks/chip";
import { ScrollShadow } from "nitro-blocks/scroll-shadow";

<ScrollShadow orientation="horizontal" size={32} showsIndicator={false}>
  <Chip.Root label="All" />
  <Chip.Root label="Open" />
  <Chip.Root label="Closed" />
</ScrollShadow>;
```

## Props

### ScrollShadow

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `orientation` | `"vertical" \| "horizontal"` | `"vertical"` | The scrolling axis. |
| `size` | `number` | `24` | Fade length in points. |
| `visibility` | `"auto" \| "always" \| "never"` | `"auto"` | When the edges fade. |
| `showsIndicator` | `boolean` | `true` | Shows the scroll indicator for the axis. |
| `styles` | `ScrollShadowStyles` | — | Style resolvers for `root` and `content`. |
| `layout` | `LayoutStyleProps` | — | Layout of the host, e.g. its height. |
| `children` | `ReactNode` | — | Scrolling content. |

## Styles

```tsx
import { ScrollShadow, type ScrollShadowStyles } from "nitro-blocks/scroll-shadow";

const styles: ScrollShadowStyles = {
  content: ({ tokens, variant }) => ({
    layout: { gap: variant === "horizontal" ? tokens.spacing.sm : tokens.spacing.md, padding: tokens.spacing.md },
  }),
};
<ScrollShadow layout={{ height: 200 }} styles={styles} />;
```

Parts: `root`, `content`. The variant is the orientation and the size is always `md`. Resolvers receive `{ tokens, variant, size, state }` with `state: { visibility; size: number }`. `scrollShadowEdges(visibility, size, metrics)` is the same fade rule as the native view, exported for tests.



## Accessibility

The host is not an accessibility element and the fade is visual only; VoiceOver reaches every child and scrolls the view with three-finger swipes. Content under a full fade is still readable by VoiceOver.
