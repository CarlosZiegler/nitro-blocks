import { Image } from "nitro-ui-renderer";
import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import { ImageViewer, imageViewerPrimitive, useImageViewerPart, type ImageViewerItem } from "../../src/components/image-viewer";

declare const lisbon: ImageLoader;
const photos: readonly ImageViewerItem[] = [{ key: "lisbon", image: lisbon, alt: "Tram climbing a street in Lisbon", caption: "Lisbon" }];
const labels = { close: "Close", share: "Share", save: "Save", error: "The photo could not load.", retry: "Try again", zoomIn: "Zoom in", zoomOut: "Zoom out" };
const api = imageViewerPrimitive.createApi();

<ImageViewer.Root
  label="Trip photos"
  images={photos}
  labels={labels}
  api={api}
  onOpenChange={(open, details) => details.reason === "swipe" && open}
  onIndexChange={(index, details) => details.reason === "trigger" && index}
  onShare={(item) => item.key}
  counterLabel={(position, count) => `${position} of ${count}`}
  maxZoom={5}
>
  <ImageViewer.Trigger index={0} label="Open photo, Lisbon">
    <Image image={lisbon} layout={{ width: 96, height: 96 }} />
  </ImageViewer.Trigger>
</ImageViewer.Root>;

api.current?.open(0);
api.current?.close("agent");

// @ts-expect-error Every image needs a description.
const missingAlt: ImageViewerItem = { key: "x", image: lisbon };
// @ts-expect-error The viewer needs its localized labels.
<ImageViewer.Root label="Photos" images={photos} />;
// @ts-expect-error A trigger opens one image by index.
<ImageViewer.Trigger label="Open">{null}</ImageViewer.Trigger>;

function CustomPart() {
  useImageViewerPart({ part: "caption" }, "toolbar");
  // @ts-expect-error Another family's part cannot attach.
  useImageViewerPart({ part: "indicator" }, "toolbar");
}

void missingAlt;
