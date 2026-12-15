import { afterEach, expect, test } from "bun:test";
import { createElement, useState } from "react";
import { compileForRenderTest } from "./compiled-renderer";

const { components, render, flush, nativeHosts } = await compileForRenderTest<{
  ThemeProvider: typeof import("../src/theme").ThemeProvider;
  FoldAwareSplit: typeof import("../src/foldable").FoldAwareSplit;
  TabletopLayout: typeof import("../src/foldable").TabletopLayout;
  FoldSafeContainer: typeof import("../src/foldable").FoldSafeContainer;
  FoldSafeOverlays: typeof import("../src/foldable").FoldSafeOverlays;
  FoldToolbarDock: typeof import("../src/foldable").FoldToolbarDock;
  useAdaptiveColumns: typeof import("../src/foldable").useAdaptiveColumns;
  useAdaptiveGridPanes: typeof import("../src/foldable").useAdaptiveGridPanes;
  useFoldSafeSheetDetents: typeof import("../src/foldable").useFoldSafeSheetDetents;
  useFoldSidebarWidth: typeof import("../src/foldable").useFoldSidebarWidth;
  useOverlayRegion: typeof import("../src/foldable").useOverlayRegion;
  useTabletopFolded: typeof import("../src/foldable").useTabletopFolded;
  useToolbarDock: typeof import("../src/foldable").useToolbarDock;
  useHingeAngle: typeof import("nitro-blocks-foldable").useHingeAngle;
  useWindowLayout: typeof import("nitro-blocks-foldable").useWindowLayout;
  setMockWindowLayout: typeof import("nitro-blocks-foldable/testing").setMockWindowLayout;
  resetMockWindowLayout: typeof import("nitro-blocks-foldable/testing").resetMockWindowLayout;
}>(`
  export { ThemeProvider } from "../src/theme";
  export {
    FoldAwareSplit,
    TabletopLayout,
    FoldSafeContainer,
    FoldSafeOverlays,
    FoldToolbarDock,
    useAdaptiveColumns,
    useAdaptiveGridPanes,
    useFoldSafeSheetDetents,
    useFoldSidebarWidth,
    useOverlayRegion,
    useTabletopFolded,
    useToolbarDock,
  } from "../src/foldable";
  export { useHingeAngle, useWindowLayout } from "nitro-blocks-foldable";
  export { setMockWindowLayout, resetMockWindowLayout } from "nitro-blocks-foldable/testing";
`);

const {
  ThemeProvider,
  FoldAwareSplit,
  TabletopLayout,
  FoldSafeContainer,
  FoldSafeOverlays,
  FoldToolbarDock,
  setMockWindowLayout,
  resetMockWindowLayout,
} = components;

type Host = { label?: string; accessibilityHidden?: boolean; isUserInteractionEnabled?: boolean; layout?: Record<string, unknown> };
const pane = (label: string) => (nativeHosts("KitSemantics") as Host[]).find((host) => host.label === label);

let increments: (() => void) | undefined;
let shownCount = -1;
function Counter() {
  const [count, setCount] = useState(0);
  increments = () => setCount((value) => value + 1);
  shownCount = count;
  return null;
}

function mount(reducedMotion = false) {
  render(
    createElement(
      ThemeProvider,
      { scheme: "light", reducedMotion },
      createElement(
        FoldAwareSplit.Root,
        null,
        createElement(FoldAwareSplit.Primary, { label: "List" }, createElement(Counter)),
        createElement(FoldAwareSplit.Secondary, { label: "Detail" }),
      ),
    ),
  );
}

afterEach(() => {
  render(null);
  resetMockWindowLayout();
});

test("panes follow the posture and keep their state", () => {
  setMockWindowLayout("foldBook");
  mount();
  expect(pane("List")?.layout).toMatchObject({ position: "absolute", left: 0, width: 336.5 });
  expect(pane("Detail")?.layout).toMatchObject({ left: 336.5, width: 336.5 });
  flush(() => increments?.());

  flush(() => setMockWindowLayout("foldClosed"));
  expect(pane("List")?.layout).toMatchObject({ left: 0, width: 337 });
  // The hidden pane stays mounted, out of reach of touch and screen readers.
  expect(pane("Detail")).toMatchObject({ accessibilityHidden: true, isUserInteractionEnabled: false });

  flush(() => setMockWindowLayout("foldTabletop"));
  expect(pane("List")?.layout).toMatchObject({ top: 0, height: 336.5, width: 841 });
  expect(pane("Detail")?.layout).toMatchObject({ top: 336.5 });
  expect(pane("Detail")?.accessibilityHidden).toBe(false);
  // The counter in the primary pane kept its state through three postures.
  expect(shownCount).toBe(1);
});

test("tabletop puts content above the fold and controls below it", () => {
  setMockWindowLayout("flipTabletop");
  render(
    createElement(
      ThemeProvider,
      { scheme: "light" },
      createElement(
        TabletopLayout.Root,
        null,
        createElement(TabletopLayout.Content, { label: "Chart" }),
        createElement(TabletopLayout.Controls, { label: "Controls" }),
      ),
    ),
  );
  expect(pane("Chart")?.layout).toMatchObject({ position: "absolute", top: 0, height: 457.5 });
  expect(pane("Controls")?.layout).toMatchObject({ position: "absolute", top: 457.5 });

  flush(() => setMockWindowLayout("flipFlat"));
  expect(pane("Chart")?.layout).toMatchObject({ flex: 1 });
  expect(pane("Chart")?.layout?.position).toBeUndefined();
});

test("a fresh native object for the initial hinge reading keeps one React snapshot", () => {
  const reading = { angle: 90, status: "partiallyOpen" } as const;
  const source = setMockWindowLayout("foldBook");
  let reads = 0;
  source.getHingeAngle = () => {
    reads++;
    return { ...reading };
  };
  const rendered: unknown[] = [];
  function Angle() {
    rendered.push(components.useHingeAngle());
    return null;
  }

  render(createElement(Angle));
  expect(reads).toBeGreaterThan(1);
  expect(rendered).toEqual([reading]);
  expect(source.hingeObservers).toBe(1);

  flush(() => source.emitHingeAngle({ ...reading }));
  expect(rendered).toHaveLength(1);
  flush(() => source.emitHingeAngle({ ...reading, angle: 100 }));
  expect(rendered).toHaveLength(2);
  render(null);
  expect(source.hingeObservers).toBe(0);
});

test("the mounted split follows an RTL window", () => {
  setMockWindowLayout("foldBook", { layoutDirection: "rtl" });
  mount();
  expect(pane("List")?.layout).toMatchObject({ left: 336.5 });
  expect(pane("Detail")?.layout).toMatchObject({ left: 0 });
});

test("all foldable primitives and hooks degrade cleanly on a non-foldable phone", () => {
  setMockWindowLayout("phone");
  let snapshot: Record<string, unknown> = {};
  function Probe() {
    const layout = components.useWindowLayout();
    const columns = components.useAdaptiveColumns();
    const panes = components.useAdaptiveGridPanes();
    const detents = components.useFoldSafeSheetDetents([0.3, 0.7, 1]);
    const sidebar = components.useFoldSidebarWidth();
    const dock = components.useToolbarDock();
    const region = components.useOverlayRegion();
    const folded = components.useTabletopFolded();
    const angle = components.useHingeAngle();
    snapshot = { layout, columns, panes, detents, sidebar, dock, region, folded, angle };
    return null;
  }

  let receivedDock: string | undefined;
  render(
    createElement(
      ThemeProvider,
      { scheme: "light" },
      createElement(
        FoldSafeOverlays,
        null,
        createElement(
          FoldSafeContainer,
          null,
          createElement(
            TabletopLayout.Root,
            null,
            createElement(TabletopLayout.Content, { label: "Media" }, createElement(Probe)),
            createElement(TabletopLayout.Controls, { label: "Controls" }),
          ),
          createElement(FoldToolbarDock, {
            children: (dock) => {
              receivedDock = dock;
              return null;
            },
          }),
        ),
      ),
    ),
  );

  expect((snapshot.layout as { isFoldable: boolean; posture: string }).isFoldable).toBe(false);
  expect((snapshot.layout as { posture: string }).posture).toBe("flat");
  expect(snapshot.columns).toBe(2);
  expect(snapshot.panes).toHaveLength(1);
  expect(snapshot.detents).toEqual([0.3, 0.7, 1]);
  expect(snapshot.sidebar).toBeUndefined();
  expect(snapshot.dock).toBe("bottom");
  expect(receivedDock).toBe("bottom");
  expect(snapshot.folded).toBe(false);
  expect(snapshot.angle).toBeNull();
  expect(snapshot.region).toEqual({
    insets: { top: 0, left: 0, bottom: 0, right: 0 },
    width: 402,
    height: 874,
  });
  expect(pane("Media")?.layout).toMatchObject({ flex: 1 });
  expect(pane("Media")?.layout?.position).toBeUndefined();
});

test("FoldSafeOverlays omits the overlay region when no native foldable module is available", () => {
  // No mock installed: falls back to flatWindowState (0x0, isFoldable: false).
  resetMockWindowLayout();
  let seenRegion: unknown = "unset";
  let seenFoldable = true;
  function Probe() {
    seenRegion = components.useOverlayRegion();
    seenFoldable = components.useWindowLayout().isFoldable;
    return null;
  }

  render(
    createElement(
      ThemeProvider,
      { scheme: "light" },
      createElement(
        FoldSafeOverlays,
        null,
        createElement(FoldSafeContainer, null, createElement(Probe)),
      ),
    ),
  );

  expect(seenFoldable).toBe(false);
  expect(seenRegion).toBeUndefined();
});
