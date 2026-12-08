import { expect, it, render, waitFor } from "nitro-ui-harness";
import { createListDataSource, List, View, type ViewRef } from "nitro-ui-renderer";

for (const horizontal of [false, true]) {
  const axis = horizontal ? "horizontal" : "vertical";
  it(`lays out fixed and intrinsic ${axis} list cells on the first snapshot and after resizing`, async () => {
    const source = createListDataSource<{ row: number }>();
    const views = new Map<string, ViewRef>();
    const size = horizontal ? "width" : "height";
    const origin = horizontal ? "x" : "y";

    function replaceRows(fixedExtent: number) {
      source.replaceData([
        { key: "header", type: "row", data: 104 },
        { key: "fixed", type: "row", data: 16, [size]: fixedExtent },
        { key: "footer", type: "row", data: 88 },
      ]);
    }

    function position(key: string) {
      return views.get(key)?.getFrameInWindow()[origin] ?? NaN;
    }

    replaceRows(56);
    const mounted = await render(
      <List
        horizontal={horizontal}
        dataSource={source}
        // Deliberately different from both the fixed extent and the measured content.
        estimatedItemSize={132}
        layout={{ width: 300, height: 300 }}
        renderers={{
          row: ({ item }) => (
            <View
              ref={(view) => {
                if (view) views.set(item.key, view);
                else views.delete(item.key);
              }}
              layout={{ [size]: item.data }}
            />
          ),
        }}
      />,
    );

    try {
      await waitFor(() => {
        for (const key of ["header", "fixed", "footer"]) {
          expect(views.get(key)?.getFrame()[size]).toBeGreaterThan(0);
        }
        // Wait for the native cells to receive their first positions.
        expect(position("fixed")).toBeGreaterThan(position("header"));
        expect(position("footer")).toBeGreaterThan(position("fixed"));
      });
      expect(position("fixed") - position("header")).toBeCloseTo(104, 0);
      expect(position("footer") - position("fixed")).toBeCloseTo(56, 0);

      replaceRows(72);
      await waitFor(() => {
        expect(position("fixed") - position("header")).toBeCloseTo(104, 0);
        expect(position("footer") - position("fixed")).toBeCloseTo(72, 0);
      });
    } finally {
      await mounted.unmount();
      source.release();
    }
  });
}
