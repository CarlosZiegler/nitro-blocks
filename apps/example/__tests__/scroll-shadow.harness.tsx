import { ExampleSupport } from "app-examplesupport";
import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Text, View, type ViewRef } from "nitro-ui-renderer";
import { ScrollShadow, type ScrollShadowVisibility } from "nitro-blocks/scroll-shadow";
import { ThemeProvider } from "nitro-blocks/theme";

const rows = Array.from({ length: 20 }, (_, index) => `Stop ${index + 1}`);
const tags = Array.from({ length: 12 }, (_, index) => `Tag ${index + 1}`);

it("updates the native vertical fade at the start, middle and end of the scroll range", async () => {
  const frames: Record<string, ViewRef | null> = {};
  const capture = (key: string) => (view: ViewRef | null) => {
    frames[key] = view;
  };
  const example = (visibility: ScrollShadowVisibility) => (
    <ThemeProvider scheme="light">
      <View ref={capture("viewport")}>
        <ScrollShadow layout={{ height: 200 }} size={32} visibility={visibility}>
          <View ref={capture("content")} layout={{ gap: 12 }}>
            {rows.map((row) => (
              <Text key={row}>{row}</Text>
            ))}
          </View>
        </ScrollShadow>
      </View>
    </ThemeProvider>
  );
  const mounted = await render(example("auto"));
  await waitFor(() => {
    // Frames snap to physical pixels, so at fractional densities (2.625x) sizes land within half a point.
    expect(frames.viewport?.getFrame().height).toBeCloseTo(200, 0);
    expect(frames.content?.getFrame().height).toBeGreaterThan(400);
  });
  if (Platform.OS === "ios") {
    const support = new ExampleSupport();
    await waitFor(() => expect(support.scrollMaskEdgeAlphas(false)).toEqual([1, 0]));
    support.scrollToFraction(0.5, false);
    await waitFor(() => expect(support.scrollMaskEdgeAlphas(false)).toEqual([0, 0]));
    support.scrollToFraction(1, false);
    await waitFor(() => expect(support.scrollMaskEdgeAlphas(false)).toEqual([0, 1]));

    await mounted.rerender(example("always"));
    support.scrollToFraction(0, false);
    await waitFor(() => expect(support.scrollMaskEdgeAlphas(false)).toEqual([0, 0]));
    support.scrollToFraction(1, false);
    await waitFor(() => expect(support.scrollMaskEdgeAlphas(false)).toEqual([0, 0]));
    await mounted.rerender(example("never"));
    support.scrollToFraction(0.5, false);
    await waitFor(() => expect(support.scrollMaskEdgeAlphas(false)).toEqual([]));
  }
  await mounted.unmount();
});

it("scrolls overflowing horizontal content until the last chip enters the viewport", async () => {
  const frames: Record<string, ViewRef | null> = {};
  const capture = (key: string) => (view: ViewRef | null) => {
    frames[key] = view;
  };
  const mounted = await render(
    <ThemeProvider scheme="dark">
      <View layout={{ width: 320 }}>
        <View ref={capture("viewport")}>
          <ScrollShadow orientation="horizontal" showsIndicator={false}>
            <View ref={capture("row")} layout={{ flexDirection: "row", gap: 8 }}>
              {tags.map((tag, index) => (
                <View
                  key={tag}
                  ref={index === tags.length - 1 ? capture("last") : undefined}
                  layout={{ width: 72, height: 36 }}
                />
              ))}
            </View>
          </ScrollShadow>
        </View>
      </View>
    </ThemeProvider>,
  );
  await waitFor(() => {
    expect(frames.viewport?.getFrame().height).toBeCloseTo(36, 0);
    expect(frames.viewport?.getFrame().width).toBeCloseTo(320, 0);
    expect(frames.row?.getFrame().width).toBeCloseTo(12 * 72 + 11 * 8, 0);
    expect(frames.last?.getFrameInWindow().x).toBeGreaterThan(320);
  });
  if (Platform.OS === "ios") {
    const support = new ExampleSupport();
    await waitFor(() => expect(support.scrollMaskEdgeAlphas(true)).toEqual([1, 0]));
    support.scrollToFraction(0.5, true);
    await waitFor(() => expect(support.scrollMaskEdgeAlphas(true)).toEqual([0, 0]));
    support.scrollToFraction(1, true);
    await waitFor(() => {
      const viewport = frames.viewport?.getFrameInWindow();
      const last = frames.last?.getFrameInWindow();
      if (!viewport || !last) throw new Error("Missing horizontal content");
      expect(last.x).toBeGreaterThan(viewport.x);
      expect(last.x + last.width).toBeCloseTo(viewport.x + viewport.width);
      expect(support.scrollMaskEdgeAlphas(true)).toEqual([0, 1]);
    });
  }
  await mounted.unmount();
});
