import { useContext, useState } from "react";
import { ExampleSupport } from "app-examplesupport";
import { Platform } from "nitro-ui-core";
import { Button } from "nitro-blocks/button";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Image, View, ViewControllerContext, type ViewRef } from "nitro-ui-renderer";
import { ImageFactory } from "nitro-ui-renderer/hybrids";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { ImageViewer, imageViewerPrimitive, type ImageViewerItem } from "nitro-blocks/image-viewer";
import { ThemeProvider } from "nitro-blocks/theme";
import { MediaViewerHost } from "../../../packages/nitro-blocks/src/native/media/media-viewer-host";
import type { NativeMediaViewer } from "../../../packages/nitro-blocks/src/native/media/NativeMediaViewer.nitro";
import { ZoomViewHost } from "../../../packages/nitro-blocks/src/native/media/zoom-view-host";
import dunes from "../src/assets/photos/dunes.jpg";
import fjord from "../src/assets/photos/fjord.jpg";
import harbor from "../src/assets/photos/harbor.jpg";

const photos: readonly ImageViewerItem[] = [
  { key: "dunes", image: dunes, alt: "Dunes", caption: "Dunes, late afternoon" },
  { key: "fjord", image: fjord, alt: "Fjord" },
  { key: "harbor", image: harbor, alt: "Harbor" },
];
const labels = { close: "Close", share: "Share", error: "Could not load", retry: "Retry", zoomIn: "Zoom in", zoomOut: "Zoom out" };
const thumb = { width: 80, height: 80 } as const;

function Gallery(props: Partial<React.ComponentProps<typeof ImageViewer.Root>>) {
  return (
    <ImageViewer.Root label="Trip photos" images={photos} labels={labels} {...props}>
      <View layout={{ flexDirection: "row", gap: 4 }}>
        {photos.map((photo, index) => (
          <ImageViewer.Trigger key={photo.key} index={index} label={`Open ${photo.alt}`} layout={thumb}>
            <Image image={photo.image} layout={thumb} resizeMode="cover" />
          </ImageViewer.Trigger>
        ))}
      </View>
    </ImageViewer.Root>
  );
}

it("opens at an image, pages and closes through the agent with reasons", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("route");
  const api = imageViewerPrimitive.createApi();
  const events: string[] = [];
  const shared: string[] = [];
  const mounted = await render(
    <ThemeProvider scheme="dark">
      <AgentProvider registry={registry} route="route">
        <Gallery
          api={api}
          agentId="viewer"
          onOpenChange={(open, details) => events.push(`${open ? "open" : "close"}:${details.source}:${details.reason}`)}
          onIndexChange={(index, details) => events.push(`index ${index}:${details.source}:${details.reason}`)}
          onShare={(photo) => shared.push(photo.key)}
        />
      </AgentProvider>
    </ThemeProvider>,
  );
  expect(api.current?.open(1)).toBe("accepted");
  // The close button inside the presented viewer registers in the foreground presentation.
  await waitFor(() => expect(registry.query({ name: "Close" })).toHaveLength(1), { timeout: 3000 });
  if (Platform.OS === "ios") {
    const support = new ExampleSupport();
    await waitFor(() => expect(support.presentedControllerName()).toBe("MediaViewerController"));
  }
  const [viewer] = registry.query({ name: "Trip photos" });
  expect(viewer?.value).toBe(1);
  expect(await registry.act({ steps: [{ ref: viewer!.ref, action: "next" }] })).toEqual([{ status: "accepted" }]);
  expect(await registry.act({ steps: [{ ref: viewer!.ref, action: "share" }] })).toEqual([{ status: "accepted" }]);
  expect(shared).toEqual(["harbor"]);
  expect(await registry.act({ steps: [{ ref: viewer!.ref, action: "previous" }] })).toEqual([{ status: "accepted" }]);
  expect(registry.query({ name: "Trip photos" })[0]?.value).toBe(1);
  const [close] = registry.query({ name: "Close" });
  expect(await registry.act({ steps: [{ ref: close!.ref, action: "press" }] })).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(registry.query({ name: "Close" })).toHaveLength(0), { timeout: 3000 });
  if (Platform.OS === "ios") {
    const support = new ExampleSupport();
    await waitFor(() => expect(support.presentedControllerName()).toBeUndefined(), { timeout: 3000 });
  }
  expect(events).toEqual([
    "index 1:api:command",
    "open:api:command",
    "index 2:agent:command",
    "index 1:agent:command",
    "close:agent:close-button",
  ]);
  await mounted.unmount();
});

it("closes with VoiceOver's escape, and a declined escape keeps it open", async () => {
  if (Platform.OS !== "ios") return;
  const support = new ExampleSupport();
  const api = imageViewerPrimitive.createApi();
  const reasons: string[] = [];
  let decline = true;
  const mounted = await render(
    <ThemeProvider scheme="light">
      <Gallery
        api={api}
        onOpenChange={(open, details) => {
          reasons.push(`${open}:${details.reason}`);
          if (!open && decline) details.preventDefault();
        }}
      />
    </ThemeProvider>,
  );
  expect(api.current?.open(0)).toBe("accepted");
  await waitFor(() => expect(support.presentedControllerName()).toBe("MediaViewerController"));
  // Give the entrance time to land so the escape starts from the open viewer.
  await new Promise<void>((resolve) => setTimeout(resolve, 800));
  expect(support.performAccessibilityEscape()).toBe(true);
  await new Promise<void>((resolve) => setTimeout(resolve, 900));
  expect(support.presentedControllerName()).toBe("MediaViewerController");
  decline = false;
  expect(support.performAccessibilityEscape()).toBe(true);
  await waitFor(() => expect(support.presentedControllerName()).toBeUndefined(), { timeout: 3000 });
  expect(reasons).toEqual(["true:command", "false:escape", "false:escape"]);
  await mounted.unmount();
});

it("a disabled viewer refuses to open and an empty one is unavailable", async () => {
  const api = imageViewerPrimitive.createApi();
  const empty = imageViewerPrimitive.createApi();
  const mounted = await render(
    <ThemeProvider scheme="light">
      <View>
        <Gallery api={api} disabled />
        <ImageViewer.Root label="Nothing" images={[]} labels={labels} api={empty} />
      </View>
    </ThemeProvider>,
  );
  expect(api.current?.open()).toBe("disabled");
  expect(empty.current?.open()).toBe("unavailable");
  await mounted.unmount();
});

it("waits for the controlled owner to select the agent's next and previous pages", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("route");
  function ControlledGallery() {
    const [index, setIndex] = useState(1);
    return <Gallery defaultOpen index={index} onIndexChange={setIndex} agentId="controlled-viewer" />;
  }
  const mounted = await render(
    <ThemeProvider scheme="dark">
      <AgentProvider registry={registry} route="route">
        <ControlledGallery />
      </AgentProvider>
    </ThemeProvider>,
  );
  try {
    await waitFor(() => expect(registry.query({ name: "Close" })).toHaveLength(1));
    const [viewer] = registry.query({ name: "Trip photos" });
    expect(await registry.act({ steps: [{ ref: viewer!.ref, action: "next" }] })).toEqual([{ status: "accepted" }]);
    expect(registry.query({ name: "Trip photos" })[0]?.value).toBe(2);
    expect(await registry.act({ steps: [{ ref: viewer!.ref, action: "previous" }] })).toEqual([{ status: "accepted" }]);
    expect(registry.query({ name: "Trip photos" })[0]?.value).toBe(1);
    const support = new ExampleSupport();
    const [close] = registry.query({ name: "Close" });
    expect(await registry.act({ steps: [{ ref: close!.ref, action: "press" }] })).toEqual([{ status: "accepted" }]);
    await waitFor(() => {
      if (Platform.OS === "ios") {
        expect(support.presentedControllerName()).toBeUndefined();
      } else {
        expect(support.hasNativeWindow("Trip photos")).toBe(false);
      }
    }, { timeout: 3000 });
  } finally {
    await mounted.unmount();
  }
});

it("removes the Android window and restores its thumbnail if the anchor unmounts mid-flight", async () => {
  if (Platform.OS !== "android") return;
  const support = new ExampleSupport();
  const refs: { host?: NativeMediaViewer; thumbnail?: ViewRef } = {};
  const frame = { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 } as const;
  const screen = (show: boolean) => (
    <View layout={{ flex: 1 }}>
      <View ref={(view) => { if (view) refs.thumbnail = view; }} layout={thumb}>
        <Image image={dunes} layout={thumb} resizeMode="cover" />
      </View>
      {show && (
        <MediaViewerHost
          ref={(view) => { if (view) refs.host = view; }}
          sourceView={refs.thumbnail}
          layout={frame}
          scrimColor={0}
          dark
          reducedMotion={false}
          springDuration={1}
          springDamping={1}
          accessibilityText="Detaching viewer"
          currentImageStatus="loaded"
        >
          <View layout={frame} />
        </MediaViewerHost>
      )}
    </View>
  );
  const mounted = await render(screen(false));
  try {
    await mounted.rerender(screen(true));
    refs.host?.present();
    await waitFor(() => {
      expect(support.hasNativeWindow("Detaching viewer")).toBe(true);
      expect(refs.thumbnail?.opacity).toBe(0);
    });
    await mounted.rerender(screen(false));
    await waitFor(() => {
      expect(support.hasNativeWindow("Detaching viewer")).toBe(false);
      expect(refs.thumbnail?.opacity).toBe(1);
    });
  } finally {
    await mounted.unmount();
  }
});

it("rejects upward swipes and can dismiss after interrupting a cancelled drag on Android", async () => {
  if (Platform.OS !== "android") return;
  const support = new ExampleSupport();
  const reasons: string[] = [];
  const mounted = await render(
    <ThemeProvider scheme="dark">
      <Gallery defaultOpen onOpenChange={(open, details) => { if (!open) reasons.push(details.reason); }} />
    </ThemeProvider>,
  );
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const touch = (phase: "down" | "move" | "up" | "cancel", y: number) =>
    expect(support.dispatchNativeTouch("Trip photos", phase, 0.5, y)).toBe(true);
  try {
    await waitFor(() => expect(support.hasNativeWindow("Trip photos")).toBe(true));
    await wait(1800);
    touch("down", 0.5);
    touch("move", 0.44);
    touch("move", 0.34);
    touch("up", 0.27);
    expect(reasons).toEqual([]);

    touch("down", 0.4);
    touch("move", 0.44);
    touch("move", 0.53);
    touch("cancel", 0.53);
    expect(reasons).toEqual([]);

    touch("down", 0.4);
    for (const y of [0.44, 0.55, 0.65]) {
      await wait(16);
      touch("move", y);
    }
    await wait(16);
    touch("up", 0.65);
    await waitFor(() => expect(reasons).toEqual(["swipe"]), { timeout: 3000 });
    await waitFor(() => expect(support.hasNativeWindow("Trip photos")).toBe(false));
  } finally {
    await mounted.unmount();
  }
});

it("restores Android drag feedback immediately with reduced motion", async () => {
  if (Platform.OS !== "android") return;
  const support = new ExampleSupport();
  const refs: { host?: NativeMediaViewer; stage?: ViewRef; chrome?: ViewRef } = {};
  const frame = { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 } as const;
  let presented = false;
  const mounted = await render(
    <View layout={{ flex: 1 }}>
      <MediaViewerHost
        ref={(view) => { if (view) refs.host = view; }}
        layout={frame}
        scrimColor={0}
        dark
        reducedMotion
        springDuration={0.45}
        springDamping={1}
        accessibilityText="Reduced motion viewer"
        currentImageStatus="loaded"
        onPresented={() => { presented = true; }}
      >
        <View ref={(view) => { if (view) refs.stage = view; }} layout={frame}>
          <ZoomViewHost
            layout={frame}
            maxZoom={4}
            doubleTapZoom={2.5}
            reducedMotion
            springDuration={0.3}
            springDamping={1}
            accessibilityText="Photo"
            zoomInLabel="Zoom in"
            zoomOutLabel="Zoom out"
          />
        </View>
        <View ref={(view) => { if (view) refs.chrome = view; }} layout={{ height: 24 }} />
      </MediaViewerHost>
    </View>,
  );
  const touch = (phase: "down" | "move" | "cancel", y: number) =>
    expect(support.dispatchNativeTouch("Reduced motion viewer", phase, 0.5, y)).toBe(true);
  try {
    refs.host?.present();
    await waitFor(() => expect(presented).toBe(true));
    const restingFrame = refs.stage?.getFrameInWindow();
    touch("down", 0.45);
    touch("move", 0.49);
    touch("move", 0.55);
    expect(refs.stage?.getFrameInWindow()).toEqual(restingFrame);
    expect(refs.chrome?.opacity).toBeLessThan(1);
    touch("cancel", 0.55);
    expect(refs.stage?.getFrameInWindow()).toEqual(restingFrame);
    expect(refs.chrome?.opacity).toBe(1);
  } finally {
    await mounted.unmount();
  }
});

it("keeps the stage tappable during a pending load and reverses a close before reopening", async () => {
  const support = new ExampleSupport();
  const refs: {
    host?: NativeMediaViewer;
    thumbnail?: ViewRef;
    nextThumbnail?: ViewRef;
    stage?: ViewRef;
    button?: ViewRef;
  } = {};
  const frame = { position: "absolute", left: 0, top: 0, right: 0, bottom: 0 } as const;
  const events: string[] = [];
  const zooms: number[] = [];
  const stageActions: string[] = [];
  const photo = await ImageFactory.createBlankImageAsync(80, 80, true, { r: 0.9, g: 0.6, b: 0.3, a: 1 });
  const nextPhoto = await ImageFactory.createBlankImageAsync(80, 80, true, { r: 0.2, g: 0.5, b: 0.9, a: 1 });
  function Fixture({ show, status }: { show: boolean; status: "loading" | "error" }) {
    const viewport = useContext(ViewControllerContext)!.view.getFrame();
    const hostLayout = { position: "absolute", left: 0, top: 0, width: viewport.width, height: viewport.height } as const;
    return (
      <ThemeProvider scheme="light">
        <View layout={{ flex: 1 }}>
          <View ref={(view) => { if (view) refs.thumbnail = view; }} layout={thumb}>
            <Image image={photo} layout={thumb} resizeMode="cover" />
          </View>
          <View ref={(view) => { if (view) refs.nextThumbnail = view; }} layout={thumb}>
            <Image image={nextPhoto} layout={thumb} resizeMode="cover" />
          </View>
          {show && (
            <MediaViewerHost
              ref={(view) => { if (view) refs.host = view; }}
              sourceView={refs.thumbnail}
              layout={hostLayout}
              scrimColor={0xffffffff}
              dark={false}
              reducedMotion={false}
              springDuration={0.45}
              springDamping={1}
              accessibilityText="Loading viewer"
              currentImageStatus={status}
              onPresented={() => { events.push("presented"); }}
              onDismissed={() => { events.push("dismissed"); }}
            >
              <View ref={(view) => { if (view) refs.stage = view; }} layout={frame}>
                <ZoomViewHost
                  layout={frame}
                  maxZoom={4}
                  doubleTapZoom={2.5}
                  reducedMotion
                  springDuration={0.3}
                  springDamping={1}
                  accessibilityText="Pending photo"
                  zoomInLabel="Zoom in"
                  zoomOutLabel="Zoom out"
                  onZoomChange={(scale) => zooms.push(scale)}
                />
                <View
                  ref={(view) => { if (view) refs.button = view; }}
                  layout={{ position: "absolute", left: 24, top: 120, width: 160, height: 48 }}
                >
                  <Button.Root
                    label={status === "error" ? "Retry photo" : "Stage action"}
                    onPress={() => { stageActions.push(status === "error" ? "retry" : "stage"); }}
                  />
                </View>
              </View>
            </MediaViewerHost>
          )}
        </View>
      </ThemeProvider>
    );
  }

  if (Platform.OS === "ios") {
    await waitFor(() => expect(support.presentedControllerName()).toBeUndefined(), { timeout: 3000 });
  }
  const mounted = await render(<Fixture show={false} status="loading" />);
  try {
    await mounted.rerender(<Fixture show status="loading" />);
    const host = refs.host!;
    await waitFor(() => expect(host.getFrame().width).toBeGreaterThan(1), { timeout: 3000 });
    host.present();
    const expectStageInteractive = () => {
      expect(refs.stage?.opacity).toBe(1);
      expect(refs.stage?.isUserInteractionEnabled).toBe(true);
    };
    await waitFor(() => {
      expect(events).toEqual(["presented"]);
      expectStageInteractive();
    }, { timeout: 5000 });

    const pressStage = () => {
      const button = refs.button!.getFrameInWindow();
      const stage = refs.stage!.getFrameInWindow();
      const x = (button.x - stage.x + button.width / 2) / stage.width;
      const y = (button.y - stage.y + button.height / 2) / stage.height;
      for (const phase of ["down", "up"] as const) {
        expect(support.dispatchNativeTouch("Loading viewer", phase, x, y)).toBe(true);
      }
    };
    if (Platform.OS === "android") {
      pressStage();
      await waitFor(() => expect(stageActions).toEqual(["stage"]));
      const touch = (phase: "down" | "up") =>
        expect(support.dispatchNativeTouch("Loading viewer", phase, 0.5, 0.5)).toBe(true);
      touch("down");
      touch("up");
      await new Promise<void>((resolve) => setTimeout(resolve, 70));
      touch("down");
      touch("up");
      await waitFor(() => expect(zooms).toEqual([2.5]));
    }

    host.dismiss();
    host.present();
    await waitFor(() => expect(events).toEqual(["presented", "presented"]), { timeout: 5000 });
    expectStageInteractive();

    host.dismiss();
    host.sourceView = refs.nextThumbnail;
    host.present();
    await waitFor(() => {
      expect(refs.thumbnail?.opacity).toBe(1);
      expect(refs.nextThumbnail?.opacity).toBe(0);
    }, { timeout: 5000 });
    await waitFor(() => expect(events).toEqual(["presented", "presented", "presented"]), { timeout: 5000 });

    await mounted.rerender(<Fixture show status="error" />);
    expectStageInteractive();
    if (Platform.OS === "android") {
      pressStage();
      await waitFor(() => expect(stageActions).toEqual(["stage", "retry"]));
    }
    host.dismiss();
    await waitFor(() => expect(events).toEqual(["presented", "presented", "presented", "dismissed"]), { timeout: 5000 });
    expect(refs.nextThumbnail?.opacity).toBe(1);
  } finally {
    await mounted.unmount();
  }
}, 18000);
