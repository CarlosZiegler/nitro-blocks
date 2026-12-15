# Badge

Badge marks a count, a short status, or a dot on a corner. Use it for unread counts and small statuses. For a sentence, use Alert. For a person, use Avatar and put the badge on it with `Badge.Anchor`.

Counts above the cap render as the cap followed by `+`, such as `9+` for `maxCount={9}`. The accessible name stays the full count.

## Anatomy

```tsx
import { Avatar } from "nitro-blocks/avatar";
import { Badge } from "nitro-blocks/badge";

<Badge.Anchor>
  <Avatar.Root name="Amara Linden" size="lg" />
  <Badge.Root count={3} intent="danger" variant="solid" size="sm" />
</Badge.Anchor>
```

| Part | Description |
| --- | --- |
| `Root` | The pill, the dot, or both. |
| `Label` | The visible text. |
| `Dot` | A small status mark. |
| `Anchor` | Places the last child on a corner of the children before it. |

## Usage

```tsx
import { Badge } from "nitro-blocks/badge";

export function Unread() {
  return <Badge.Root count={3} intent="danger" variant="solid" />;
}
```

## Variants and sizes

`intent` is `default`, `accent`, `success`, `warning`, or `danger`. `variant` is `solid`, `soft`, or `outline`. `soft` is the default. `size` is `sm`, `md`, or `lg`. `md` is the default.

```tsx
import { Badge } from "nitro-blocks/badge";

<>
  <Badge.Root label="New" intent="accent" variant="outline" size="sm" />
  <Badge.Root dot intent="success" accessibilityLabel="Online" />
</>
```

## States

A badge is not pressed, disabled, or busy. `dot` draws a mark. With no label and no count, the badge is only that mark. `decorative` removes the accessible name when a parent already describes the status.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | — | Visible and spoken text. Wins over `count`. |
| `count` | `number` | — | Numeric value. Display is capped. |
| `maxCount` | `number` | `99` | Largest count shown in full. |
| `accessibilityLabel` | `string` | `label` or full count | Spoken name. |
| `intent` | `"default" \| "accent" \| "success" \| "warning" \| "danger"` | `"default"` | Color. |
| `variant` | `"solid" \| "soft" \| "outline"` | `"soft"` | Fill treatment. |
| `size` | `"sm" \| "md" \| "lg"` | `"md"` | Height and type size. |
| `dot` | `boolean` | `false` | Draws the status mark. |
| `decorative` | `boolean` | `false` | Hides the badge from assistive tech. |
| `children` | `ReactNode` | Default anatomy | Supply a custom arrangement of parts. |
| `styles` | `BadgeProps["styles"]` | — | Per-part style resolvers. |
| `api` | `Controller<BadgeActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |

### Dot

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `BadgePart` | `"dot"` | Overrides the style slot resolved from `styles`. |

### Label

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `BadgePart` | `"label"` | Overrides the style slot resolved from `styles`. |
| `children` | `string` | The display label | Optional text override. Renders nothing without text. |

### Anchor

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `placement` | `"top-end" \| "top-start" \| "bottom-end" \| "bottom-start"` | `"top-end"` | Corner for the last child. |
| `layout` | `LayoutStyleProps` | — | Layout of the wrapping box. |
| `children` | `ReactNode` | — | Content followed by its anchored badge. |

The last child is the badge. Everything before it is the content.

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => BadgeState` | Display label, spoken label, count, whether a dot is showing, and the intent. |

## Styles

`BadgeState` contains `displayLabel: string`, `spokenLabel: string`, `count: number | undefined`, `hasDot: boolean`, `intent: BadgeIntent`.

The resolver receives `tokens`, `variant`, `size`, and `state`.

```tsx
import { Badge } from "nitro-blocks/badge";

<Badge.Root
  count={3}
  intent="danger"
  styles={{
    label: ({ tokens, state }) => ({
      text: { color: state.intent === "danger" ? tokens.colors.dangerForeground : tokens.colors.foreground },
    }),
  }}
/>
```

Custom parts inside `Badge.Root` resolve their styles with `useBadgePart(props, "dot")`.

## Accessibility

Role `text`. The name is the spoken label: a custom `accessibilityLabel`, then `label`, then the full normalized count. The visible string may be `99+` while the name is `120`. A dot with no count still needs `accessibilityLabel`. `decorative` sets `accessibilityHidden`.

## Agent API

Read-only. The agent entry has role `status`. The name is the spoken label, the value is the count when there is one and the visible label otherwise, and the text is the visible label. A decorative badge does not register, and neither does a badge with no spoken label, such as a dot without `accessibilityLabel`.
