# LiquidMetal

LiquidMetal fills a surface, or rings it, with flowing molten chrome: multi-band specular reflections, beveled edge refraction and subtle prismatic dispersion across a button, emblem or badge. It is meant for one premium moment per screen (an upgrade button, a plan card). It renders as polished silver in light mode and liquid obsidian chrome in dark mode, so `foreground` text stays readable on it. Use `Button` with the `primary` variant for ordinary calls to action.

The metal is a native shader (Metal on iOS, AGSL on Android 13+) drawn behind the children. It stops off screen and in the background, slows down in Low Power Mode, Battery Saver or when the device is warm, and holds still under Reduce Motion.

## Installation

Check the [installation guide](https://nitroui.zietec.dev/docs/installation/) for availability. For releases on npm, run the following commands.

```sh
bun add nitroui-kit nitro-ui-glass@0.6.1 nitro-links@0.6.1
bun run nitro-ui prepare
```

## Usage

```tsx
import { Text } from "nitro-ui-renderer";
import { LiquidMetal } from "nitroui-kit/liquid-metal";
import { textStyle, useTheme } from "nitroui-kit/theme";

export function UpgradeBadge() {
  const { tokens } = useTheme();
  return (
    <LiquidMetal.Root radius={tokens.radius.full} layout={{ height: 52, alignItems: "center", justifyContent: "center" }}>
      <Text {...textStyle(tokens, "headline")}>Upgrade to Pro</Text>
    </LiquidMetal.Root>
  );
}
```

To make it tappable, put it inside a `PressableFeedback` or use it as the content of a `ghost` button; LiquidMetal itself takes no touches and has no role.

## Anatomy

```tsx
import { LiquidMetal } from "nitroui-kit/liquid-metal";

<LiquidMetal.Root variant="fill">
  {/* content drawn on the metal */}
</LiquidMetal.Root>
```

| Part | Description |
| --- | --- |
| `Root` | The native metal, taking its own layout, with the children drawn above it. |

## Props

### LiquidMetal.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `variant` | `"fill" \| "border"` | `"fill"` | Cover the surface or ring it. |
| `radius` | `number` | `radius.control` | Corner radius of the metal shape. |
| `borderWidth` | `number` | `1.5` | Ring width in points for `border`. |
| `tint` | `ColorValue` | — | A faint color cast. |
| `strength` | `number` | `1` | Opacity, 0 to 1. |
| `speed` | `number` | `1` | Clock multiplier; 1 is slow and subtle. |
| `paused` | `boolean` | `false` | Holds the reflections still. |
| `reducedMotion` | `boolean` | theme | `true` holds the reflections still; `false` cannot override the theme. |
| `styles` | `LiquidMetalProps["styles"]` | — | Style resolver for `root`. |
| `api` | `Controller<LiquidMetalActions>` | — | Attached controller. |
| `label` | `string` | — | Name for the agent registry only. |
| `agentId` | `string` | — | Registers a read-only agent entry. Without it the surface stays out of the registry. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |
| `children` | `ReactNode` | — | Content drawn on the metal. |

## Variants and sizes

`variant` is `fill` (the default) or `border`, a ring `borderWidth` points wide around content on its own surface. There is one size, `content`. `radius` defaults to `radius.control`. `tint` casts a faint color over the metal, e.g. the accent. `strength` sets the opacity and `speed` the pace of the reflections.

```tsx
import { LiquidMetal } from "nitroui-kit/liquid-metal";
import { useTheme } from "nitroui-kit/theme";

export function PlanCardFrame() {
  const { tokens } = useTheme();
  return <LiquidMetal.Root variant="border" borderWidth={2} radius={tokens.radius.card} tint={tokens.colors.accent} />;
}
```

## States

The metal follows the theme's scheme. `paused` and Reduce Motion (or `reducedMotion`) hold the reflections still; the surface stays metallic.

## Customization

`LiquidMetalState` contains `variant`, `animated: boolean`, `reducedMotion: boolean`. The resolver receives `tokens`, `variant`, `size` (`"content"`) and `state`.

```tsx
import { LiquidMetal } from "nitroui-kit/liquid-metal";

<LiquidMetal.Root styles={{ root: ({ tokens }) => ({ layout: { paddingHorizontal: tokens.spacing.lg } }) }} />
```

Custom parts inside `LiquidMetal.Root` resolve their styles with `useLiquidMetalPart(props, "root")`.


A metal ring can mark the assistant's "Pro" model in a chat's model picker without coupling the two families: wrap the option's content in `LiquidMetal.Root variant="border"`.

## Controller API

```tsx
import { liquidMetalPrimitive } from "nitroui-kit/liquid-metal";

const api = liquidMetalPrimitive.createApi();
api.current?.getState();
```

| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => LiquidMetalState` | `variant`, `animated` and `reducedMotion`. |

## Agent API

Read-only, and only with `agentId`. Role `group`, named by `label`.

## Accessibility

The metal is decorative and is not an accessibility element; the content on it keeps its own semantics. Light metal carries dark `foreground` text and graphite metal carries light text, so use `foreground` (not `accentForeground`) on it. Keep reflections subtle: they move behind text.

## Platform notes

| | iOS | Android |
| --- | --- | --- |
| Drawing | Metal fragment shader behind the children, on `CADisplayLink` up to 60 Hz. | AGSL `RuntimeShader` (Android 13+) behind the children, on the `Choreographer`. Android 12 and older draw a moving linear-gradient sheen. |
| Pausing | No frames off screen, hidden or in the background; 30 Hz in Low Power Mode or a serious thermal state; still when critical. | No frames detached, hidden or off screen; 30 Hz in Battery Saver or a severe thermal status; still when critical. |

Inspired by [libraries.dev](https://libraries.dev/metal).

## Related

- [BorderBeam](../border-beam/README.md)
- [Surface](../surface/README.md)
