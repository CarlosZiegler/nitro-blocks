import { expect, it, render, waitFor } from "nitro-ui-harness";
import { View, type ViewRef } from "nitro-ui-renderer";
import { mockWindowState, resetMockWindowLayout, setMockWindowLayout } from "nitro-blocks-foldable/testing";
import { Dialog } from "nitro-blocks/dialog";
import { FoldSafeOverlays } from "nitro-blocks/foldable";
import { Popover } from "nitro-blocks/popover";

async function mountWindow() {
  let viewport: ViewRef | null = null;
  const mounted = await render(<View ref={(view) => { viewport = view; }} layout={{ flex: 1 }} />);
  await waitFor(() => expect(viewport?.getFrame().width).toBeGreaterThan(0));
  const { width, height } = viewport!.getFrame();
  const fold = width / 2;
  const book = mockWindowState("foldBook");
  const source = setMockWindowLayout({
    ...book, width, height,
    displayFeatures: [{ ...book.displayFeatures[0]!, bounds: { x: fold, y: 0, width: 0, height } }],
  });
  return { mounted, fold, width, height, source };
}

for (const pane of ["leading", "trailing"] as const) {
  it(`keeps a native popover near the ${pane} hinge edge in its pane`, async () => {
    const { mounted, fold, width, height } = await mountWindow();
    let marker: ViewRef | null = null;
    try {
      await mounted.rerender(
        <FoldSafeOverlays pane={pane}>
          <View layout={{ position: "absolute", left: pane === "leading" ? fold - 57 : fold + 1, top: height * 0.4, width: 56 }}>
            <Popover.Root label="Open" title="Details" open arrow={pane === "leading" ? "left" : "right"}>
              <Popover.Trigger />
              <Popover.Content>
                <View ref={(view) => { marker = view; }} layout={{ height: 24 }} />
              </Popover.Content>
            </Popover.Root>
          </View>
        </FoldSafeOverlays>,
      );
      await waitFor(() => {
        const frame = marker?.getFrameInWindow();
        expect(frame?.width).toBeGreaterThan(0);
        const left = pane === "leading" ? 0 : fold;
        const right = pane === "leading" ? fold : width;
        expect(frame!.x).toBeGreaterThanOrEqual(left - 1);
        expect(frame!.x + frame!.width).toBeLessThanOrEqual(right + 1);
      });
    } finally {
      await mounted.unmount();
      resetMockWindowLayout();
    }
  });
}

it("repositions an open native dialog when its window starts spanning a fold", async () => {
  const { mounted, fold, width, height, source } = await mountWindow();
  const book = source.getState();
  let marker: ViewRef | null = null;
  try {
    source.setState(mockWindowState("phone", { width, height }));
    await mounted.rerender(
      <FoldSafeOverlays pane="leading">
        <Dialog.Root label="Edit" title="Edit draft" cancelLabel="Cancel" variant="custom" value>
          <Dialog.Content>
            <View ref={(view) => { marker = view; }} layout={{ height: 32 }} />
          </Dialog.Content>
        </Dialog.Root>
      </FoldSafeOverlays>,
    );
    await waitFor(() => {
      const frame = marker?.getFrameInWindow();
      expect(frame?.width).toBeGreaterThan(0);
      expect(frame!.x + frame!.width).toBeGreaterThan(fold);
    });
    source.setState(book);
    await waitFor(() => {
      const frame = marker?.getFrameInWindow();
      expect(frame?.width).toBeGreaterThan(0);
      expect(frame!.x + frame!.width).toBeLessThanOrEqual(fold + 1);
    });
  } finally {
    await mounted.unmount();
    resetMockWindowLayout();
  }
});
