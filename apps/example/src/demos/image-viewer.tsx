import { useState } from "react";
import { Image, Text, View } from "nitro-ui-renderer";
import type { ImageLoader } from "nitro-ui-renderer/hybrids";
import { Button } from "nitro-blocks/button";
import { ImageViewer, imageViewerPrimitive, type ImageViewerItem } from "nitro-blocks/image-viewer";
import { textStyle, useTheme } from "nitro-blocks/theme";
import canyon from "../assets/photos/canyon.jpg";
import dunes from "../assets/photos/dunes.jpg";
import fjord from "../assets/photos/fjord.jpg";
import glacier from "../assets/photos/glacier.jpg";
import harbor from "../assets/photos/harbor.jpg";
import meadow from "../assets/photos/meadow.jpg";
import { defineStrings, format, useStrings } from "../i18n";
import { DemoPage } from "../shell/DemoPage";
import { DemoRow, DemoSection } from "../shell/DemoSection";

const strings = defineStrings({
  en: {
    example: "Example",
    exampleNote: "A trip gallery: tap a photo and it grows out of its thumbnail. Pinch or double tap to zoom, swipe to page, swipe down to close.",
    viewer: "Trip photos",
    open: "Open photo, {alt}",
    close: "Close",
    share: "Share",
    save: "Save",
    error: "This photo could not load.",
    retry: "Try again",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    zoom: "Zoom {percent} percent",
    counter: "{position} of {count}",
    dunes: "Wind-shaped dunes under an orange sky",
    fjord: "A fjord between snowy mountains, in portrait",
    harbor: "A harbor at dusk with a pale moon",
    meadow: "A green meadow under a clear sky",
    glacier: "A glacier field in soft light, in portrait",
    canyon: "Red canyon walls in a wide panorama",
    dunesCaption: "Dunes, late afternoon",
    fjordCaption: "Fjord, morning",
    harborCaption: "Harbor, dusk",
    states: "States",
    statesNote: "Loading and errors: the second photo fails on purpose; the viewer offers a retry.",
    broken: "A photo that fails to load",
    controlled: "Controlled",
    controller: "Controller",
    controlledNote: "The screen owns open and index and records why each changed.",
    openThird: "Open the third photo",
    last: "Last change: {what}",
    shared: "Shared {key}",
    saved: "Saved {key}",
    none: "none",
  },
});

const failing: ImageLoader = { loadImage: () => Promise.reject(new Error("offline")) } as unknown as ImageLoader;

export default function ImageViewerDemo() {
  const t = useStrings(strings);
  const { tokens } = useTheme();
  const [last, setLast] = useState<string>(t.none);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [api] = useState(() => imageViewerPrimitive.createApi());
  const note = textStyle(tokens, "footnote", tokens.colors.muted);
  const labels = { close: t.close, share: t.share, save: t.save, error: t.error, retry: t.retry, zoomIn: t.zoomIn, zoomOut: t.zoomOut };
  const photos: readonly ImageViewerItem[] = [
    { key: "dunes", image: dunes, alt: t.dunes, caption: t.dunesCaption },
    { key: "fjord", image: fjord, alt: t.fjord, caption: t.fjordCaption },
    { key: "harbor", image: harbor, alt: t.harbor, caption: t.harborCaption },
    { key: "meadow", image: meadow, alt: t.meadow },
    { key: "glacier", image: glacier, alt: t.glacier },
    { key: "canyon", image: canyon, alt: t.canyon },
  ];
  const withFailure: readonly ImageViewerItem[] = [photos[0]!, { key: "broken", image: failing, alt: t.broken }, photos[2]!];
  const counterLabel = (position: number, count: number) => format(t.counter, { position, count });
  const zoomLabel = (scale: number) => format(t.zoom, { percent: Math.round(scale * 100) });
  const thumb = { width: 104, height: 104 } as const;
  const grid = { flexDirection: "row", flexWrap: "wrap", gap: tokens.spacing.xs } as const;

  return (
    <DemoPage>
      <DemoSection title={t.example} description={t.exampleNote}>
        <ImageViewer.Root
          label={t.viewer}
          images={photos}
          labels={labels}
          counterLabel={counterLabel}
          zoomLabel={zoomLabel}
          onShare={(photo) => setLast(format(t.shared, { key: photo.key }))}
          onSave={(photo) => setLast(format(t.saved, { key: photo.key }))}
          agentId="image-viewer-gallery"
        >
          <View layout={grid}>
            {photos.map((photo, position) => (
              <ImageViewer.Trigger key={photo.key} index={position} label={format(t.open, { alt: photo.alt })} layout={thumb}>
                <Image image={photo.image} layout={thumb} resizeMode="cover" />
              </ImageViewer.Trigger>
            ))}
          </View>
        </ImageViewer.Root>
        <Text {...note}>{format(t.last, { what: last })}</Text>
      </DemoSection>

      <DemoSection title={t.states} description={t.statesNote}>
        <ImageViewer.Root label={t.viewer} images={withFailure} labels={labels} counterLabel={counterLabel}>
          <View layout={grid}>
            {withFailure.map((photo, position) => (
              <ImageViewer.Trigger key={photo.key} index={position} label={format(t.open, { alt: photo.alt })} layout={thumb}>
                {photo.key === "broken" ? (
                  <View layout={thumb} style={{ background: tokens.colors.surfaceSecondary }} />
                ) : (
                  <Image image={photo.image} layout={thumb} resizeMode="cover" />
                )}
              </ImageViewer.Trigger>
            ))}
          </View>
        </ImageViewer.Root>
      </DemoSection>

      <DemoSection title={t.controlled} description={t.controlledNote}>
        <ImageViewer.Root
          label={t.viewer}
          images={photos}
          labels={labels}
          counterLabel={counterLabel}
          open={open}
          index={index}
          api={api}
          onOpenChange={(next, details) => {
            setOpen(next);
            setLast(`${next ? "open" : "close"} · ${details.reason}`);
          }}
          onIndexChange={(next, details) => {
            setIndex(next);
            setLast(`${next} · ${details.reason}`);
          }}
        >
          <View layout={grid}>
            {photos.slice(0, 3).map((photo, position) => (
              <ImageViewer.Trigger key={photo.key} index={position} label={format(t.open, { alt: photo.alt })} layout={thumb}>
                <Image image={photo.image} layout={thumb} resizeMode="cover" />
              </ImageViewer.Trigger>
            ))}
          </View>
        </ImageViewer.Root>
      </DemoSection>
      <DemoSection title={t.controller}>
        <DemoRow>
          <Button.Root label={t.openThird} variant="secondary" size="sm" onPress={() => {
              api.current?.open(2);
            }}
          />
        </DemoRow>
      </DemoSection>
    </DemoPage>
  );
}
