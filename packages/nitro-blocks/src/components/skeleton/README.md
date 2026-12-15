# Skeleton

Skeleton holds the shape of content that has not loaded. Use a preset for a list, a card, or lines of text. Use `Circle`, `Rect`, and `Line` when the layout is your own. Use `Skeleton.Group` when several placeholders are one loading moment. Wrap the real content in `AutoSkeleton` when the placeholder should follow that content.

Placeholders pulse by changing opacity. That breath is the default. Pass `animation="shimmer"` for the native highlight sweep. Both share `motion.duration.shimmerCycle` and run on the native side, not in a JavaScript loop. Reduced motion leaves the placeholders static.

## Anatomy

```tsx
import { AutoSkeleton, Skeleton } from "nitro-blocks/skeleton";

function ProfileCard() {
  return <></>;
}

<>
  <Skeleton.Group label="Loading feed" loading>
    <Skeleton.Root label="Title" variant="text" count={2} />
    <Skeleton.Root label="Body" variant="text" count={3} />
  </Skeleton.Group>
  <AutoSkeleton label="Loading profile" loading>
    <ProfileCard />
  </AutoSkeleton>
</>
```

| Part | Description |
| --- | --- |
| `Root` | One placeholder. It renders a preset, or your shapes, while `loading` is true. |
| `Group` | Shares `loading` and one motion across the roots inside it. |
| `Shape` | A rounded block. `Circle` and `Rect` are shapes with a default part. |
| `Line` | A text-height bar. |
| `Circle` | A round shape. |
| `Rect` | A rectangular shape. |
| `AutoSkeleton` | Traces the wrapped content and draws a bone for each text line, image, and short control. |

While a root is loading and you pass no children, it renders the preset for `variant`. Pass children to draw your own shapes. When `loading` is false, the root renders only `children`.

Wrap a subtree in `AutoSkeleton.Ignore` to leave it out of the trace.

## Usage

```tsx
import { AutoSkeleton, Skeleton } from "nitro-blocks/skeleton";

function ProfileCard() {
  return <></>;
}

export function FeedPlaceholder() {
  return <Skeleton.Root label="Loading feed" variant="row" count={2} />;
}

export function ProfilePlaceholder() {
  return (
    <AutoSkeleton label="Loading profile" loading>
      <ProfileCard />
    </AutoSkeleton>
  );
}
```

## Variants and sizes

`variant` is `row`, `card`, or `text`. There is one size, `content`. `count` sets how many rows or lines the preset draws. A card ignores `count` and draws one card.

```tsx
import { Skeleton } from "nitro-blocks/skeleton";

<>
  <Skeleton.Root label="Loading card" variant="card" />
  <Skeleton.Root label="Loading article" variant="text" count={3} />
</>
```

## States

`loading` defaults to true. A group overrides `loading` on every root inside it. A nested group inherits that same loading state, motion, and busy region, so it does not start a second one. The group frame stays mounted when loading ends, and only the busy flag and the motion change. `animation` defaults to `pulse`. Pass `shimmer` for the highlight sweep. `reducedMotion` follows the theme, which includes the system preference. Passing `true` keeps one placeholder still; `false` cannot restart motion that the system or the app turned off. Motion runs only while loading and motion is allowed. A grouped root does not start a second animation and does not announce itself.

## Layout

`AutoSkeleton` lays its children out and covers them while `loading` is true, so the frame does not jump when the content appears. Mount the content you will show. The trace is not remembered from an earlier visit.

A text label becomes one pill per line, about the cap height and centered on the line. An image becomes a block with that view's corner radius. A control at most 56 points tall becomes one block: a button, or a filled view whose contents are only text. Taller cards and rows keep the bones of their text and images. Hairlines under 2 points are skipped.

The line boxes follow the label's font, width, and line limit. A custom paragraph inset can shift a bar by a few points, and iOS measures lines with TextKit, which can sit a few points off a label that draws with content insets. While loading, the direct child is hidden and its opacity is restored to 1 when loading ends. One motion covers the group. Reduce Motion leaves the bones static.

The trace follows clipping ancestors. iOS composites the bones through rounded bounds and native alpha masks. Android applies rectangular and rounded container clips while drawing the bones.

## Props

### Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Accessible name of the busy region. Required. |
| `busyLabel` | `string` | — | Spoken busy value. |
| `variant` | `"row" \| "card" \| "text"` | `"row"` | Preset used when there are no children. |
| `count` | `number` | `2` for rows, `3` for text | How many preset rows or lines. |
| `loading` | `boolean` | `true` | Ignored inside a group, which owns the flag. |
| `animation` | `"pulse" \| "shimmer"` | `"pulse"` | Opacity pulse, or the highlight sweep. Inside a group, the group's animation applies. |
| `reducedMotion` | `boolean` | theme | `true` forces the static placeholder. `false` does not override the theme. Inside a group the group's motion applies, and this changes only the reported state. |
| `styles` | `SkeletonProps["styles"]` | — | Per-part style resolvers. |
| `api` | `Controller<SkeletonActions>` | — | Attached controller. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged onto the root. |
| `children` | `ReactNode` | Variant preset while loading | Shapes while loading, or the loaded content once loading ends. |

### Group

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Name of the single busy region. Required. |
| `busyLabel` | `string` | — | Spoken busy value. |
| `loading` | `boolean` | `true` | Toggles every root in the group. |
| `animation` | `"pulse" \| "shimmer"` | `"pulse"` | One motion for every root in the group. A nested group keeps this choice. |
| `api` | `Controller<SkeletonActions>` | — | Reads the group's loading state. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Layout of the busy region. |
| `children` | `ReactNode` | — | Placeholders that share the group’s loading state. |

### AutoSkeleton

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Accessible name of the busy region while loading. Required. |
| `busyLabel` | `string` | — | Spoken busy value. |
| `loading` | `boolean` | `true` | Covers the children with bones while true. |
| `animation` | `"pulse" \| "shimmer"` | `"pulse"` | Opacity pulse, or a highlight that stays on the bones. |
| `reducedMotion` | `boolean` | theme | `true` forces static bones. `false` does not override the theme. |
| `agentId` | `string` | — | Stable agent id. |
| `layout` | `LayoutStyleProps` | — | Layout of the busy region. |
| `children` | `ReactNode` | — | The content the bones are traced from. |

### Shape, Rect

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `width` | `LayoutLength` | `32` for `Shape`, `"100%"` for `Rect` | Width of the block. |
| `height` | `LayoutLength` | `32` for `Shape`, `12` for `Rect` | Height of the block. |
| `radius` | `number` | `radius.sm` | Corner radius. |
| `part` | `SkeletonPart` | Matching part name | Overrides the style slot resolved from `styles`. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged last. |

### Line

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `width` | `LayoutLength` | `"100%"` | Width of the bar. |
| `height` | `number` | `12` | Height of the bar. The corners round to half of it. |
| `part` | `SkeletonPart` | `"line"` | Overrides the style slot resolved from `styles`. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged last. |

### Circle

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `size` | `number` | `40` | Diameter. |
| `part` | `SkeletonPart` | `"circle"` | Overrides the style slot resolved from `styles`. |
| `layout` | `LayoutStyleProps` | — | Extra layout merged last. |

Shapes render nothing once their root stops loading.

## Controller API

| Action | Signature | Result |
| --- | --- | --- |
| `getState` | `() => SkeletonState` | `loading`, `animated`, `reducedMotion`, and `animation`. |

## Styles

`SkeletonState` contains `loading: boolean`, `animated: boolean`, `reducedMotion: boolean`, and `animation` (`"pulse"` or `"shimmer"`).

The resolver receives `tokens`, `variant`, `size` (`"content"`), and `state`.

```tsx
import { Skeleton } from "nitro-blocks/skeleton";

<Skeleton.Root
  label="Loading feed"
  styles={{
    line: ({ tokens }) => ({
      style: { background: tokens.colors.surfaceTertiary, cornerRadius: 6 },
    }),
  }}
/>
```

Custom parts inside `Skeleton.Root` resolve their styles with `useSkeletonPart(props, "line")`.

## Accessibility

A root that owns its presentation is one busy text region named by `label`. A group is that region for every root inside it, so a feed does not announce once per line. Nested roots are `accessibilityHidden`. The pulse and the shimmer are not accessibility elements. Reduced motion removes the animation and leaves the placeholders. `AutoSkeleton` is one busy region while it loads, and its bones are not separate elements.

## Agent API

Read-only. Role `status`. The name is `label`, the value is `busyLabel`, and the state is `{ busy: loading }`. A grouped root does not register. The entry goes away when loading ends. `AutoSkeleton` registers the same way while it is loading.
