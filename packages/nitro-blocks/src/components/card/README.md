# Card

A card groups related content and actions on one surface: a summary, a route, a settings preview. A static card is a plain container and its children keep their own semantics and actions. A pressable card is one button: the whole surface opens something, so it holds no other controls.

Use `Surface` for a bare themed container without card anatomy, and `ListGroup` for rows of settings or navigation.

## Anatomy

```tsx
import { Card } from "nitro-blocks/card";

<Card.Root>
  <Card.Header>
    <Card.Title>Route 12</Card.Title>
    <Card.Description>Six stops</Card.Description>
  </Card.Header>
  <Card.Body />
  <Card.Footer />
</Card.Root>
```

| Part | Description |
| --- | --- |
| `Root` | The surface: a token fill (with `shadow.surface` in light mode), an outline or Liquid Glass, with `radius.card`. Pressable when it has `onPress`. |
| `Header` | Stacks the title and description. Built from `title` and `description` when `Root` has no children. |
| `Title` | The card's heading, in the headings rotor. |
| `Description` | Secondary text under the title, `muted`. |
| `Body` | Main content. A string renders as body text; anything else lays out in a column. |
| `Footer` | Actions or metadata in a wrapping row. A string renders as a footnote. |

## Usage

```tsx
import { Card } from "nitro-blocks/card";

export function CardExample() {
  return <Card.Root title="Weekly summary" description="Twelve deliveries completed." />;
}
```

## Variants and sizes

| Variant | Look |
| --- | --- |
| `default` | `surface` fill, `shadow.surface` in light mode. |
| `secondary` | `surfaceSecondary` fill, no shadow. |
| `tertiary` | `surfaceTertiary` fill, no shadow. |
| `outline` | No fill, a 1 pt `border` line. |
| `glass` | Liquid Glass through `MaterialView`, opaque fallback otherwise. |

Sizes `sm | md | lg` (default `md`) set the padding (`spacing.md`, `lg`, `xl`), the gap and the type steps (title `headline` or `title3`, description `footnote` or `subheadline`).

```tsx
import { Card } from "nitro-blocks/card";

<Card.Root variant="outline" size="lg">
  <Card.Header>
    <Card.Title>Route 12</Card.Title>
    <Card.Description>Six stops, 14 km</Card.Description>
  </Card.Header>
  <Card.Body>Next pickup at 9:00.</Card.Body>
  <Card.Footer>Updated just now</Card.Footer>
</Card.Root>;
```

## States

- **Pressed** (pressable only): the card springs to `motion.pressedScale` while the touch is down and springs back on release. The scale runs natively; Reduce Motion keeps the card at full size and the press only dims it.
- **Disabled** (pressable only): `opacity.disabled`, no press from touch, VoiceOver, the agent or the controller.

```tsx
import { Card } from "nitro-blocks/card";

<Card.Root label="Open route" onPress={() => {}} title="Route 12" disabled />;
```

## Liquid Glass

`variant="glass"` draws the card on `MaterialView`. Glass belongs over media and maps, not behind long body text: keep glass cards short.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `variant` | `"default" \| "secondary" \| "tertiary" \| "outline" \| "glass"` | `"default"` | Surface treatment. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Padding and type size. |
| `title` | `string` | — | Builds the default header when there are no children. |
| `description` | `string` | — | Builds the default header when there are no children. |
| `styles` | `CardStyles` | — | Per-part style resolvers. |
| `layout` | `LayoutStyleProps` | — | Layout of the card. |
| `children` | `ReactNode` | — | Card content. |
| `onPress` | `(details: ActionDetails) => void` | — | Makes the whole card one button. |
| `label` | `string` | — | Required with `onPress`: the spoken and agent name. |
| `hint` | `string` | — | VoiceOver hint of a pressable card. |
| `disabled` | `boolean` | `false` | Pressable cards only. |
| `haptic` | `HapticStyle \| "none"` | `"light"` | Impact felt on a touch press. |
| `api` | `Controller<CardActions>` | — | Controller from `cardPrimitive.createApi()`. |
| `agentId` | `string` | — | Stable agent identity. |
| `confirm` | `Confirmation` | — | Localized confirmation the agent must pass before pressing. |

### Header, Body, Footer

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `CardPart` | the part's own name | Resolve another part's style. |
| `children` | `ReactNode` | — | Content. `Body` and `Footer` render a string as text. |

### Title, Description

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `CardPart` | `"title"` / `"description"` | Resolve another part's style. |
| `children` | `string` | required | The text. Required. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `press` | `(source?: ActionSource) => ActionStatus` | `accepted`, `disabled`, `refused` (handler called `preventDefault()`) or `unavailable`. |

Only a pressable card attaches a controller.

## Styles

```tsx
import { Card, type CardStyles } from "nitro-blocks/card";

const styles: CardStyles = {
  root: ({ tokens, state }) => ({ style: { opacity: state.disabled ? 0.3 : 1 } }),
  title: ({ tokens, variant }) => ({
    text: { color: variant === "glass" ? tokens.colors.foreground : tokens.colors.accent },
  }),
};
<Card.Root styles={styles} title="Weekly summary" />;
```

Resolvers receive `{ tokens, variant, size, state }` with `state: { pressable: boolean; disabled: boolean }`. Custom children opt in with `part` or `useCardPart(props, "body")`.

## Accessibility

- A static card is not an accessibility element; VoiceOver reaches its children one by one. `Title` is a heading.
- A pressable card is one button named by `label`, with `hint` and the disabled trait. Its content is read through the label, so keep the label complete (e.g. "Route 12, six stops").
- Touch, VoiceOver activation, the agent and the controller share one press path. Only touch plays the haptic.

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `press` | none | Pressable cards only: component `Card`, role `button`, named by `label`. Asks for `confirm` when set. |

A static card is read-only and adds no entry; its children register themselves.

## Platform notes

Card shadows on Android require API 31 or later.
