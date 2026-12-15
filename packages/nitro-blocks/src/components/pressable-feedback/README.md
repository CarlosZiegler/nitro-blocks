# PressableFeedback

Turns any content into one accessible button with native press feedback: a card, a row, an album tile. The content is decorative; `label` names the whole control. The feedback (`scale`, `highlight`, `opacity` or `none`) runs as a native animation, and under Reduce Motion it becomes an instant dim. It is also the body every action family in the kit is built on. Use `Button` or `IconButton` when the control is a standard button, and `ListRow` for list rows.

## Anatomy

```tsx
import { Text } from "nitro-ui-renderer";
import { PressableFeedback } from "nitro-blocks/pressable-feedback";

export function Anatomy() {
  return (
    <PressableFeedback.Root label="Open album Summer" feedback="highlight" onPress={() => {}}>
      <Text>{"Summer"}</Text>
    </PressableFeedback.Root>
  );
}
```

| Part | Description |
| --- | --- |
| `PressableFeedback.Root` | The native pressable host around the content. It owns the name, the press, the long press and the feedback. |
| `highlight` (style part) | The overlay drawn over the content while pressed with `feedback="highlight"`. It is not a component; style it through `styles.highlight`. |

## Usage

```tsx
import { Text, View } from "nitro-ui-renderer";
import { PressableFeedback } from "nitro-blocks/pressable-feedback";
import { textStyle, useTheme } from "nitro-blocks/theme";

export function AlbumCard({ open }: { open: () => void }) {
  const { tokens } = useTheme();
  return (
    <PressableFeedback.Root label="Open album Summer in Lisbon" onPress={open}>
      <View layout={{ padding: 16, gap: 4 }} style={{ background: tokens.colors.surface, cornerRadius: tokens.radius.card }}>
        <Text {...textStyle(tokens, "headline")}>{"Summer in Lisbon"}</Text>
        <Text {...textStyle(tokens, "subheadline", tokens.colors.muted)}>{"248 photos"}</Text>
      </View>
    </PressableFeedback.Root>
  );
}
```

A long press needs a name for its assistive action:

```tsx
import { Text } from "nitro-ui-renderer";
import { PressableFeedback } from "nitro-blocks/pressable-feedback";

export function Note({ open, showOptions }: { open: () => void; showOptions: () => void }) {
  return (
    <PressableFeedback.Root label="Open note Groceries" onPress={open} onLongPress={showOptions} longPressLabel="Show options">
      <Text>{"Groceries"}</Text>
    </PressableFeedback.Root>
  );
}
```

## Variants and sizes

The variant is the feedback:

| `feedback` | Pressed | Released |
| --- | --- | --- |
| `scale` (default) | Timing (`motion.duration.pressIn`) to `motion.pressedScale`. | `spring.snappy` back to 1. |
| `highlight` | The `foreground` color at `motion.highlightOpacity` (12%) over the content, at once. | Fades out over `motion.duration.stateChange`. |
| `opacity` | Dims to `motion.pressedOpacity` at once. | Fades back over `motion.duration.stateChange`. |
| `none` | Nothing moves. | — |

Under Reduce Motion every look except `none` dims the content instantly instead. There are no sizes: the content decides the size.

However short the touch, the pressed look stays on screen for a moment. Inside a scroll view a quick tap lands and lifts in the same frame, so on iOS the touch tracker holds a finished tap pressed for 0.1 s before it releases, and Android keeps the view's pressed state for the system's pressed-state duration. A scroll, a drag out or disabling the control still releases at once, and a new touch takes over from a held tap.

## States

- **Disabled**: dims to `opacity.disabled`, refuses presses and long presses, and stops tracking touches.
- **Pressed**: follows the finger with 32 pt of slack, as UIKit controls do; leaving the area releases it, a scroll or a sheet drag cancels it.
- **Long press**: fires after `longPressDuration` (0.5 s) with a medium impact; the press that follows is dropped.

## Props

### `PressableFeedback.Root`

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | The name of the whole content. |
| `children` | `ReactNode` | required | Decorative content; its text is not read separately. |
| `onPress` | `(details: ActionDetails) => void` | — | Runs on every accepted press. |
| `onLongPress` | `(details: ActionDetails) => void` | — | Runs after a held touch or the assistive action. Requires `longPressLabel`. |
| `longPressLabel` | `string` | — | Spoken name of the long-press action for assistive technology. |
| `longPressDuration` | `number` | `0.5` | Seconds before the long press (iOS). |
| `feedback` | `"scale" \| "highlight" \| "opacity" \| "none"` | `"scale"` | See Variants. |
| `role` | `"button" \| "link"` | `"button"` | Use `link` when the content navigates to a web destination. |
| `disabled` | `boolean` | `false` | Refuses every press. |
| `hint` | `string` | — | Accessibility hint. |
| `haptic` | `"light" \| "medium" \| "heavy" \| "none"` | `"light"` | Impact on a touch press. Long presses use medium impact. Set `"none"` to mute both. |
| `api` | `Controller<PressableFeedbackActions>` | — | From `pressableFeedbackPrimitive.createApi()`. |
| `agentId` | `string` | — | Stable agent identity. |
| `confirm` | `{ message, approveLabel, cancelLabel }` | — | Asks before an agent presses. |
| `styles` | `PressableFeedbackStyles` | — | `root` and `highlight` resolvers. |
| `layout` | `LayoutProps` | — | Layout of the host. |

`PressSurface` is the body that `PressableFeedback.Root` and the other action families render. It takes the native host props (`label`, `role`, `hint`, `disabled`, `busy`, `busyLabel`, `onPress`, `onLongPress`, `longPressLabel`, `longPressDuration`, `minimumHitSize` (44), `layout`) plus a required `feedback` and `surface` (the shape's `layout` and `style`), and an optional `material` (`SurfaceMaterial`: Liquid Glass with an opaque `fallback`), `shadow`, `opacity`, `highlight` and `pressedTint`. `pressedTint` fades a colour over the surface to `motion.highlightOpacity` together with the `scale` press, so a solid fill visibly changes under the finger. `Button`, `IconButton`, `CloseButton`, `FloatingActionButton` and `ToggleButton` pass their content colour, which lightens a dark fill and darkens a light one. Live glass and Reduce Motion leave the tint out. It has no controller, agent entry, haptic or style parts, and its `onPress` and `onLongPress` receive `isTouch: boolean` instead of `ActionDetails`.

`usePressFeedback(feedback, restingOpacity, tinted)` is the hook inside `PressSurface`. It returns `hostRef`, `highlightRef` and `onPressedChange`, and runs the press-in and press-out frames of `pressFrames` as native animations with the theme's motion tokens. `pressFrames(feedback, reducedMotion, tokens, restingOpacity, tinted)` returns `{ pressIn, pressOut }`; `feedbackFrames` returns the single frame pair of a look without the tint.

## Controller API

```tsx
import { useState } from "react";
import { Text } from "nitro-ui-renderer";
import { PressableFeedback, pressableFeedbackPrimitive } from "nitro-blocks/pressable-feedback";

export function Tile({ open }: { open: () => void }) {
  const [api] = useState(pressableFeedbackPrimitive.createApi);
  return (
    <PressableFeedback.Root label="Open tile" api={api} onPress={open}>
      <Text>{"Tile"}</Text>
    </PressableFeedback.Root>
  );
}
```

| Action | Signature | Result |
| --- | --- | --- |
| `press` | `(source?: ActionSource) => ActionStatus` | `accepted`, `disabled`, `refused`, or `unavailable` without `onPress`. |
| `longPress` | `(source?: ActionSource) => ActionStatus` | The same; `unavailable` without `onLongPress`. |

## Styles

```tsx
import { Text } from "nitro-ui-renderer";
import { PressableFeedback, type PressableFeedbackStyles } from "nitro-blocks/pressable-feedback";

const styles: PressableFeedbackStyles = {
  root: ({ tokens }) => ({ style: { cornerRadius: tokens.radius.card } }),
  highlight: ({ tokens }) => ({ style: { background: tokens.colors.accent } }),
};

export function Row() {
  return (
    <PressableFeedback.Root label="Storage" feedback="highlight" styles={styles} onPress={() => {}}>
      <Text>{"Storage"}</Text>
    </PressableFeedback.Root>
  );
}
```

Parts: `root`, `highlight`. The resolver receives `{ tokens, variant, size: "content", state: { disabled } }` where `variant` is the feedback. Give the root the content's `cornerRadius` so the highlight follows its shape.

Custom parts inside `PressableFeedback.Root` resolve their styles with `usePressableFeedbackPart(props, "highlight")`.

## Accessibility

- One element with the `button` (or `link`) trait named by `label`; the content's own text is not read.
- A long press is listed as a custom action named `longPressLabel`.
- Disabled adds `notEnabled`.
- On iOS, the touch area grows to 44 × 44 pt around small content without changing its layout. On Android, the host reserves a 44 × 44 dp area.
- Reduce Motion replaces movement with an instant dim.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `press` | none | Listed when `onPress` is provided. |
| `longPress` | none | Listed only with `onLongPress`. |

The entry has `component: "PressableFeedback"`, `role: "button"` or `"link"` and `state: { disabled }`.
