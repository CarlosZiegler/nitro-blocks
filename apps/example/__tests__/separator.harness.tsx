import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Text, View, type ViewRef } from "nitro-ui-renderer";
import { hairlineWidth, Separator } from "nitro-blocks/separator";
import { ThemeProvider } from "nitro-blocks/theme";

it("reads one device pixel from the platform", () => {
  const hairline = hairlineWidth();
  expect(hairline).toBeGreaterThan(0);
  expect(hairline).toBeLessThanOrEqual(0.5);
  expect(hairlineWidth()).toBe(hairline);
});

it("keeps a one-point box with insets, and stretches a vertical line to its row", async () => {
  const frames: Record<string, ViewRef | null> = {};
  const capture = (key: string) => (view: ViewRef | null) => {
    frames[key] = view;
  };
  const mounted = await render(
    <ThemeProvider scheme="dark">
      <View layout={{ width: 300, gap: 8 }}>
        <View ref={capture("horizontal")}>
          <Separator inset={{ start: 16 }} />
        </View>
        <View ref={capture("thick")}>
          <Separator variant="thick" inset={32} />
        </View>
        <View ref={capture("row")} layout={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text>Day</Text>
          <Separator orientation="vertical" layout={{ height: 24 }} />
          <Text>Week</Text>
        </View>
      </View>
    </ThemeProvider>,
  );
  await waitFor(() => {
    // Frames snap to physical pixels, so at fractional densities (2.625x) sizes land within half a point.
    expect(frames.horizontal?.getFrame().height).toBeCloseTo(1, 0);
    expect(frames.thick?.getFrame().height).toBeCloseTo(1, 0);
    expect(frames.row?.getFrame().height).toBeGreaterThanOrEqual(24);
  });
  await mounted.unmount();
});
