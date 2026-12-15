# Surface

Surface is a themed container at one of three elevations: the `surface`, `surfaceSecondary` and `surfaceTertiary` tokens, with a token radius and padding and an optional light-mode shadow. It is the building block under cards, grouped lists and panels.

Use `Card` when the content has a title, body and footer or the whole container is pressable, and `GlassSurface` for floating chrome on Liquid Glass.

## Usage

```tsx
import { Surface } from "nitro-blocks/surface";
import { Text } from "nitro-blocks/text";

export function SurfaceExample() {
  return (
    <Surface>
      <Text>Twelve deliveries completed.</Text>
    </Surface>
  );
}
```

## Variants and sizes

| Variant | Fill |
| --- | --- |
| `default` | `surface` |
| `secondary` | `surfaceSecondary` |
| `tertiary` | `surfaceTertiary` |

There are no sizes: `radius` (any `RadiusToken`, default `card`) and `padding` (any `SpacingToken`, default `lg`) set the shape.

```tsx
import { Surface } from "nitro-blocks/surface";
import { Text } from "nitro-blocks/text";

<Surface variant="secondary" radius="lg" padding="md" shadow>
  <Text variant="headline">Nested panel</Text>
</Surface>;
```

## Props

### Surface

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `variant` | `"default" \| "secondary" \| "tertiary"` | `"default"` | Elevation step. |
| `shadow` | `boolean` | `false` | Casts `shadow.surface` in light mode. |
| `radius` | `RadiusToken` | `"card"` | Corner radius token. |
| `padding` | `SpacingToken` | `"lg"` | Inner padding token. |
| `styles` | `SurfaceStyles` | — | Style resolver for `root`. |
| `layout` | `LayoutStyleProps` | — | Merged over the padding. |
| `children` | `ReactNode` | — | Content. |

## Styles

```tsx
import { Surface, type SurfaceStyles } from "nitro-blocks/surface";

const styles: SurfaceStyles = {
  root: ({ tokens, variant, state }) => ({
    layout: { padding: tokens.spacing[state.padding], gap: tokens.spacing.sm, borderWidth: variant === "tertiary" ? 1 : 0 },
    style: { borderColor: tokens.colors.border },
  }),
};
<Surface styles={styles} />;
```

The single part is `root`. Resolvers receive `{ tokens, variant, size: "md", state }` with `state: { shadow: boolean; radius: RadiusToken; padding: SpacingToken }`.



## Accessibility

Surface is not an accessibility element and carries no semantics; VoiceOver reads its children one by one. Give the content its own headings and labels.

## Platform notes

Surface shadows on Android require API 31 or later.
