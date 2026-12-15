# ImageViewer

An image viewer opens a photo from its thumbnail and shows it full screen: the image grows out of the thumbnail's frame and returns to it on close, pinch and double tap zoom, a swipe pages to the next image and a swipe down dismisses while the background fades with the distance. Every gesture and transition runs natively: `UIScrollView` zoom on iOS, the kit's own scale, pan and fling physics on Android.

When the full image is still loading after the opening transition, the thumbnail preview stays in the page and supports zooming and paging. If the load fails, the page shows its error and retry control.

Use `Avatar` for a person's picture and `Carousel` for images that page in place inside a screen.

## Anatomy

```tsx
import { Image } from "nitro-ui-renderer";
import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import { ImageViewer } from "nitro-blocks/image-viewer";

const labels = { close: "Close", error: "The photo could not load.", retry: "Try again", zoomIn: "Zoom in", zoomOut: "Zoom out" };

export function TramPhoto({ photo }: { photo: ImageLoader }) {
  return (
    <ImageViewer.Root label="Trip photos" images={[{ key: "tram", image: photo, alt: "A yellow tram" }]} labels={labels}>
      <ImageViewer.Trigger index={0} label="Open photo, a yellow tram">
        <Image image={photo} layout={{ width: 96, height: 96 }} resizeMode="cover" />
      </ImageViewer.Trigger>
    </ImageViewer.Root>
  );
}
```

| Part | Description |
| --- | --- |
| `Root` | Owns open state and the current index, renders its children in place and presents the viewer above the app while open. |
| `Trigger` | A thumbnail button that opens the viewer at its image. The image flies from its frame and back to it. |

While open, the viewer draws these parts itself: `content` (the scrim behind the images), `page` (one zoomable image with its loading and error states), `toolbar` (close, counter, share and save), `counter`, `caption`, `action` and `status`.

## Usage

```tsx
import { useState } from "react";
import { Image, View } from "nitro-ui-renderer";
import { ImageViewer, type ImageViewerItem } from "nitro-blocks/image-viewer";

export function Gallery({ photos }: { photos: readonly ImageViewerItem[] }) {
  const [shared, setShared] = useState<string>();
  return (
    <ImageViewer.Root
      label="Trip photos"
      images={photos}
      labels={{ close: "Close", share: "Share", error: "The photo could not load.", retry: "Try again", zoomIn: "Zoom in", zoomOut: "Zoom out" }}
      counterLabel={(position, count) => `${position} of ${count}`}
      onShare={(photo) => setShared(photo.key)}
    >
      <View layout={{ flexDirection: "row", gap: 4 }}>
        {photos.map((photo, index) => (
          <ImageViewer.Trigger key={photo.key} index={index} label={`Open photo, ${photo.alt}`}>
            <Image image={photo.image} layout={{ width: 96, height: 96 }} resizeMode="cover" />
          </ImageViewer.Trigger>
        ))}
      </View>
    </ImageViewer.Root>
  );
}
```

Each `ImageViewerItem` includes `key`, `image`, required `alt` and optional `caption`. The viewer accepts the renderer's `Image` and `ImageLoader` and loads at source resolution for zooming. It starts at most three loads at a time and caches up to six decoded images, with priority for the current page and its neighbours. For large galleries, create the loaders with `allowCaching: false` so they release decoded images when the viewer evicts them.

## States

- **Opening**: the thumbnail's image flies to its fitted frame with `motion.spring.smooth` while the scrim fades in on a separate, fixed layer and the toolbar fades in; the thumbnail hides during the flight. The full image takes over with a short crossfade.
- **Closing**: the current image, as zoomed and dragged, flies back to the thumbnail of the current index on a shorter, fully damped spring while the scrim fades out. Without a thumbnail on screen it fades and shrinks away. A close during the entrance, or an open during the exit, reverses from where everything is on screen.
- **Dragging down**: a vertical drag on an unzoomed image moves and shrinks it with the finger; the scrim fades by the distance and the chrome fades faster. A release past 12% of the height, or a fling, dismisses (reason `swipe`); otherwise it springs back.
- **Zoomed**: pinch zooms around the fingers up to `maxZoom` with rubber band past the limits; double tap zooms to `doubleTapZoom` at the tapped point and back. Pans stay inside the image's bounds and hand over to paging at its edge. Leaving a page resets its zoom.
- **Chrome**: a single tap on the image shows or hides the toolbar and caption with a fade.
- **Loading and error**: a spinner while the image loads; on failure, `labels.error` with a `labels.retry` button.
- **Reduced motion** gives opening and closing a crossfade and applies zoom changes immediately. Dragging down only fades the scrim and controls. Cancelling the drag restores their opacity immediately.

## Controlled

`open`/`defaultOpen`/`onOpenChange(open, details)` and `index`/`defaultIndex`/`onIndexChange(index, details)`. Open reasons: `trigger`, `close-button`, `swipe`, `escape` (VoiceOver's escape gesture, a hardware Escape key or Android's back) and `command`. Index reasons: `swipe`, `accessibility`, `command` and `trigger`. `details.preventDefault()` declines; a declined swipe or escape reverses the running exit back to the open viewer.

```tsx
import { useState } from "react";
import { ImageViewer, type ImageViewerItem } from "nitro-blocks/image-viewer";

const labels = { close: "Close", error: "Could not load", retry: "Retry", zoomIn: "Zoom in", zoomOut: "Zoom out" };

export function Review({ photos }: { photos: readonly ImageViewerItem[] }) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  return (
    <ImageViewer.Root
      label="Receipts"
      images={photos}
      labels={labels}
      open={open}
      onOpenChange={(next) => setOpen(next)}
      index={index}
      onIndexChange={(next) => setIndex(next)}
    />
  );
}
```

## Props

### ImageViewer.Root

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `label` | `string` | required | Required. Spoken when the viewer appears; the agent name. |
| `images` | `readonly ImageViewerItem[]` | required | Required. `{ key, image, alt, caption? }`. |
| `labels` | `ImageViewerLabels` | required | Required. `{ close, share?, save?, error, retry, zoomIn, zoomOut }`, localized. |
| `open` | `boolean` | — | Controlled open state. |
| `defaultOpen` | `boolean` | `false` | Initial open state. |
| `onOpenChange` | `(open, details: ImageViewerOpenDetails) => void` | — | Called before a change; `preventDefault()` declines. |
| `index` | `number` | — | Controlled current image. |
| `defaultIndex` | `number` | `0` | Initial image. |
| `onIndexChange` | `(index, details: ImageViewerIndexDetails) => void` | — | Called before the image changes. |
| `onShare` | `(item, index) => void` | — | Shows the share button (with `labels.share`); the app shares, e.g. through the system sheet. |
| `onSave` | `(item, index) => void` | — | Shows the save button (with `labels.save`); the app saves. |
| `counterLabel` | `(position, count) => string` | `"2 / 5"` | Counter text, 1-based. |
| `zoomLabel` | `(scale: number) => string` | `"250%"` | Announced after a zoom. |
| `maxZoom` | `number` | `4` | Largest zoom over the fitted image. |
| `doubleTapZoom` | `number` | `2.5` | Zoom of a double tap. |
| `disabled` | `boolean` | `false` | Triggers do not open the viewer. |
| `api` | `Controller<ImageViewerActions>` | — | From `imageViewerPrimitive.createApi()`. |
| `agentId` | `string` | — | Agent identity. |
| `styles` | `ImageViewerStyles` | — | Per-part style resolvers. |
| `children` | `ReactNode` | — | The thumbnails, in any layout. |

### ImageViewer.Trigger

| Prop | Type | Default | Description |
| --- | --- | --- | --- |
| `index` | `number` | required | Required. The image it opens. |
| `label` | `string` | required | Required. Spoken name, e.g. "Open photo, a yellow tram". |
| `hint` | `string` | — | Accessibility hint. |
| `layout` | `LayoutStyleProps` | — | Layout of the thumbnail. |
| `children` | `ReactNode` | required | Required. The thumbnail content, usually an `Image`. |
| `part` | `ImageViewerPart` | `"trigger"` | Style slot. |

## Controller API

```tsx
import { useState } from "react";
import { Button } from "nitro-blocks/button";
import { ImageViewer, imageViewerPrimitive, type ImageViewerItem } from "nitro-blocks/image-viewer";

const labels = { close: "Close", error: "Could not load", retry: "Retry", zoomIn: "Zoom in", zoomOut: "Zoom out" };

export function Receipt({ photos }: { photos: readonly ImageViewerItem[] }) {
  const [api] = useState(imageViewerPrimitive.createApi);
  return (
    <ImageViewer.Root label="Photos" images={photos} labels={labels} api={api}>
      <Button.Root label="Show the third photo" variant="secondary" onPress={() => void api.current?.open(2)} />
    </ImageViewer.Root>
  );
}
```

| Action | Signature | Result |
| --- | --- | --- |
| `open` | `(index?: number, source?: ActionSource) => ChangeStatus` | Opens at `index` (or the current image) with reason `command`. |
| `close` | `(source?: ActionSource) => ChangeStatus` | Closes with the flight back to the thumbnail. |
| `select` | `(index: number, source?: ActionSource) => ChangeStatus` | Shows another image; the pager springs to it. |
| `next` / `previous` | `(source?: ActionSource) => ChangeStatus` | The neighbouring image; `unavailable` at the ends. |
| `share` / `save` | `(source?: ActionSource) => ActionStatus` | Calls `onShare`/`onSave` for the current image; `unavailable` when closed or not provided. |

`fitFrame(image, box)` is the fitted frame the native viewer computes for an image, exported for tests and custom layouts.

## Styles

```tsx
import { ImageViewer, imageViewerStyles, type ImageViewerItem, type ImageViewerStyles } from "nitro-blocks/image-viewer";

const labels = { close: "Close", error: "Could not load", retry: "Retry", zoomIn: "Zoom in", zoomOut: "Zoom out" };
const styles: ImageViewerStyles = {
  content: ({ tokens }) => ({ style: { background: tokens.colors.surface } }),
  caption: (context) => ({ ...imageViewerStyles.caption?.(context), style: { background: context.tokens.colors.surfaceSecondary } }),
};

export function LightViewer({ photos }: { photos: readonly ImageViewerItem[] }) {
  return <ImageViewer.Root label="Photos" images={photos} labels={labels} styles={styles} />;
}
```

Parts: `root`, `trigger`, `content` (its background is the scrim color), `page`, `toolbar`, `counter`, `caption`, `action`, `status`. Resolvers receive `state: { open, index, count, chrome, status }`. Custom children opt in with `useImageViewerPart(props, "caption")`.

## Accessibility

- Each `Trigger` is a button named by its `label`. Opening announces the viewer's `label`; the viewer is modal, so VoiceOver stays inside it, and closing returns focus to the thumbnail.
- Each page is an image element named by the item's `alt`, with **Zoom in** and **Zoom out** actions (`labels.zoomIn`/`labels.zoomOut`); after a zoom the new scale is announced with `zoomLabel`. VoiceOver's three-finger swipe and TalkBack's scroll actions page between images.
- Activating an image with VoiceOver or TalkBack does not hide the chrome, so the close button, the counter and the share and save buttons stay on screen and reachable.
- VoiceOver's escape gesture, the Escape key and Android's back close the viewer (reason `escape`).

## Agent API

| Action | Arguments | Notes |
| --- | --- | --- |
| `open` | `index?: number` | Component `ImageViewer`, role `group`, value = current index while open, options = the images' `alt`s. |
| `close` | none | Waits for a controlled owner. |
| `select` | `index: number` | |
| `next` / `previous` | none | |
| `share` / `save` | none | Call the app's handlers. |

The close button and the share and save buttons inside the open viewer register as their own controls in the viewer's presentation.

## Platform notes

On iOS each image zooms with `UIScrollView`, nested in the pager so a zoomed image hands the pan to the pager at its edge, and the viewer presents over full screen. On Android the image runs its own scale, pan and fling physics with rubber band and releases the drag to the pager at its edge; the viewer is a full-screen window, and the back gesture closes it. On both, the scrim is a fixed layer that only fades while the image flies.
