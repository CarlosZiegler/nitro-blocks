# EmptyState

EmptyState explains a screen that has nothing to show yet, and offers the next action. It is centered: an icon in a soft tile, a title, a description, and optional primary and secondary actions.

Use it for an empty library or an empty inbox. For a loading library, use Skeleton. For a failure that is not emptiness, use Alert.

## Anatomy

```tsx
import { EmptyState } from "nitro-blocks/empty-state";

<EmptyState.Root title="No albums yet" description="Albums you add show up here.">
  <EmptyState.Icon />
  <EmptyState.Title />
  <EmptyState.Description />
  <EmptyState.Actions>
    <EmptyState.Primary />
    <EmptyState.Secondary />
  </EmptyState.Actions>
</EmptyState.Root>
```

| Part | Description |
| --- | --- |
| `Root` | Centers the block and registers the agent entry. |
| `Icon` | SF Symbol inside a soft tile. |
| `Title` | The heading. |
| `Description` | The sentence under the title. Wrapped to a comfortable width. |
| `Actions` | Row for the buttons. |
| `Primary` | Slot for the main action. |
| `Secondary` | Slot for the quieter action. |

Pass `primary` and `secondary` on the root to fill those slots without writing the parts.

## Usage

```tsx
import { Button } from "nitro-blocks/button";
import { EmptyState } from "nitro-blocks/empty-state";

export function NoAlbums() {
  return (
    <EmptyState.Root
      title="No albums yet"
      description="Albums you add on this device show up here."
      symbol="square.stack"
      primary={<Button.Root label="Add album" onPress={() => undefined} />}
      secondary={<Button.Root label="Import" variant="secondary" onPress={() => undefined} />}
    />
  );
}
```

## Variants and sizes

The only variant is `plain`. `size` is `regular` (default) or `compact`. Regular uses a 72 point tile and a larger title. Compact uses a 48 point tile and tighter type, for a section rather than a whole screen.

```tsx
import { EmptyState } from "nitro-blocks/empty-state";

<EmptyState.Root title="No messages" description="New messages land here." size="compact" />
```

## States

EmptyState is not busy, invalid, or disabled. The actions you pass bring their own pressed and disabled states. There is nothing to dismiss.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | required | Heading and accessible name. Required. |
| `description` | `string` | — | Sentence under the title. |
| `symbol` | `string` | `"tray"` | SF Symbol drawn in the tile. |
| `size` | `"compact" \| "regular"` | `"regular"` | Tile, icon, and type scale. |
| `primary` | `ReactNode` | — | Main action. |
| `secondary` | `ReactNode` | — | Second action. |
| `children` | `ReactNode` | Default anatomy | Supply a custom arrangement of parts. |
| `styles` | `EmptyStateProps["styles"]` | — | Per-part style resolvers. |
| `api` | `Controller<EmptyStateActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |

### Icon

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `EmptyStatePart` | `"icon"` | Overrides the style slot resolved from `styles`. |
| `children` | `ReactNode` | The `symbol` glyph | Replaces the glyph inside the tile. |

### Title, Description

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `EmptyStatePart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `string` | From root props | Optional text override. `Description` renders nothing without text. |

### Actions

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `EmptyStatePart` | `"actions"` | Overrides the style slot resolved from `styles`. |
| `children` | `ReactNode` | — | The action slots. |

### Primary, Secondary

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `EmptyStatePart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `children` | `ReactNode` | From root props | The action. Renders nothing when empty. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => EmptyStateState` | The current `size`. |

## Styles

`EmptyStateState` contains `size: EmptyStateSize`.

The resolver receives `tokens`, `variant` (`"plain"`), `size`, and `state`.

```tsx
import { EmptyState } from "nitro-blocks/empty-state";

<EmptyState.Root
  title="No albums yet"
  styles={{
    icon: ({ tokens }) => ({
      style: { background: tokens.colors.accentSoft },
      text: { color: tokens.colors.accentSoftForeground },
    }),
    title: ({ tokens }) => ({ text: { color: tokens.colors.foreground } }),
  }}
/>
```

Custom parts inside `EmptyState.Root` resolve their styles with `useEmptyStatePart(props, "description")`.

## Accessibility

The root is a group, so the title, the description, and the buttons stay separate elements. The title is a heading. The icon is decorative. Buttons keep the labels you give them.

## Agent API

Read-only. Role `text`. The name is the title and the text is the description. Actions on the buttons register as their own controls.

## Platform notes

Android uses a text glyph when the default SF Symbol is unavailable.
