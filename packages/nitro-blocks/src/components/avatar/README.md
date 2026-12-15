# Avatar

Avatar stands in for a person. It shows an image when one is available and initials otherwise. The initials color is chosen from the name, so the same person keeps the same color in light and dark mode.

Use `Avatar.Group` when several people share one line. People who do not fit become a `+N` count.

## Anatomy

```tsx
import { Avatar } from "nitro-blocks/avatar";

<Avatar.Root name="Amara Linden" size="lg">
  <Avatar.Image />
  <Avatar.Fallback />
</Avatar.Root>
```

| Part | Description |
| --- | --- |
| `Root` | The face, its status, and its accessible name. |
| `Image` | The photo. Hidden until it has loaded, and hidden after an error. |
| `Fallback` | Initials, or your own children, while there is no image. |
| `Group` | An overlapping stack with an overflow count. |

## Usage

```tsx
import { Avatar } from "nitro-blocks/avatar";

export function Person() {
  return <Avatar.Root name="Amara Linden" size="lg" />;
}
```

## Variants and sizes

`variant` is `circle` (default) or `rounded`. `size` is `sm` (32), `md` (40), `lg` (64), or `xl` (96). The same sizes are accepted as numbers or numeric strings. Root defaults to `40`, so its default resolver size is `"40"`. Group defaults to `"md"`.

```tsx
import { Avatar } from "nitro-blocks/avatar";

<Avatar.Root name="Amara Linden" size="xl" variant="rounded" />
```

The fallback palette is the accent, success, warning, and danger soft pairs. Dark mode uses the dark pair for the same name.

## States

Image status is `idle`, `loading`, `loaded`, or `error`. With no image the status is `idle` and the initials show. A failed image shows the initials. `decorative` removes the accessible name when the row beside the avatar already names the person.

## Controlled

Pass `status` and `onStatusChange` when the parent owns loading. Omit `status` and the avatar updates itself as the image loads. `onStatusChange` may call `preventDefault()`. A controlled avatar reports `requested` until the parent renders the next status.

```tsx
import { useState } from "react";
import { Avatar, type AvatarProps } from "nitro-blocks/avatar";

export function ControlledExample({ photo }: { photo: AvatarProps["image"] }) {
  const [status, setStatus] = useState<"idle" | "loading" | "loaded" | "error">("loading");

  return (
    <Avatar.Root
      name="Amara Linden"
      image={photo}
      sourceKey="amara"
      status={status}
      onStatusChange={(next) => setStatus(next)}
    />
  );
}
```

`Avatar.Group` takes `max` (default `3`). When there are more children than `max`, it shows `max - 1` faces and one overflow chip. `overflowLabel` replaces the spoken "N more".

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `name` | `string` | — | Used for initials and the accessible name. |
| `label` | `string` | `name` | Spoken name when it should differ. |
| `image` | image source | — | Renderer image or image loader. Supply a non-empty `sourceKey` with either. |
| `sourceKey` | `string` | — | Image identity. Required whenever `image` is supplied, including on `Avatar.Image`. |
| `variant` | `"circle" \| "rounded"` | `"circle"` | Corner of the face. |
| `size` | `AvatarSizeInput` | `40` | Face size in points. |
| `decorative` | `boolean` | `false` | Hides the face from assistive tech. |
| `status` | `"idle" \| "loading" \| "loaded" \| "error"` | internal | Controlled image status. |
| `onStatusChange` | `(status: AvatarImageStatus, details: ActionDetails) => void` | — | Fired before a status commits. |
| `styles` | `AvatarProps["styles"]` | — | Per-part style resolvers. |
| `api` | `Controller<AvatarActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. With `sourceKey`, the registered id is `agentId:sourceKey`. With only `sourceKey`, it is `sourceKey`. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |
| `children` | `ReactNode` | Image and fallback | Custom face content. |

### Image

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `image` | image source | Root `image` | Overrides the root image. Supply a non-empty `sourceKey` with it. |
| `sourceKey` | `string` | Root `sourceKey` | Image identity. Required whenever `image` is supplied. |
| `part` | `AvatarPart` | `"image"` | Overrides the style slot resolved from `styles`. |

### Fallback

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `part` | `AvatarPart` | `"fallback"` | Overrides the style slot resolved from `styles`. |
| `children` | `ReactNode` | The initials, or `?` without them | Replaces the initials. |

### Group

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `max` | `number` | `3` | Faces before the rest collapse. |
| `size` | same as Root | `"md"` | Applied to children that omit a size. |
| `variant` | `"circle" \| "rounded"` | `"circle"` | Applied to children that omit a variant. |
| `overflowLabel` | `(count: number) => string` | `"{count} more"` | Spoken name of the overflow chip. |
| `children` | `ReactNode` | — | Faces to stack in order. |
| `layout` | `SharedViewProps["layout"]` | — | Additional group layout. |

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => AvatarState` | Status, whether an image is set, the initials, and `decorative`. |
| `setStatus` | `(status: AvatarImageStatus, source?: ActionSource) => ChangeStatus` | `accepted`, `requested` while controlled, or `refused` after `preventDefault`. |
| `reset` | `(source?: ActionSource) => ChangeStatus` | Returns to the status the current image would start in. |

The same status is `accepted` and does not write again.

## Styles

`AvatarState` contains `status: AvatarImageStatus`, `hasImage: boolean`, `initials: string`, `decorative: boolean`.

The resolver receives `tokens`, `variant`, `size`, and `state`.

```tsx
import { Avatar } from "nitro-blocks/avatar";

<Avatar.Root
  name="Amara Linden"
  size="lg"
  styles={{
    fallback: ({ tokens }) => ({ text: { color: tokens.colors.foreground } }),
  }}
/>
```

Custom parts inside `Avatar.Root` resolve their styles with `useAvatarPart(props, "fallback")`.

## Accessibility

Role `image`. The name is `label` or `name`. A group overflow chip is text named by `overflowLabel`, and its visible text is `+N`. Decorative avatars are hidden.

## Agent API

Read-only. Role `image`. The name is the accessible label or person’s name. The value is the initials or `null`. Status changes go through the controller, not through an agent action.
