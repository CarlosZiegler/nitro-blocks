import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mockWindowState, mockWindowLayout, type WindowLayoutPreset } from "nitro-blocks-foldable/testing";
import {
  adaptiveColumns,
  adaptiveGridPanes,
  foldOverlayInsets,
  foldOverlayRegion,
  foldSafePadding,
  foldSafeSheetDetents,
  foldSidebarWidth,
  foldSplitLayout,
  toolbarDock,
} from "../src/foldable/geometry";

import { resolveToastRegionLayout } from "../src/components/toast/primitive";

test("Nitrogen uses the foldable peer's own native module configuration", () => {
  const generated = new URL("../../nitro-blocks-foldable/nitrogen/generated/", import.meta.url);
  for (const file of [
    "shared/c++/NitroFoldableCxxModule.cpp",
    "apple/NitroFoldableAutolinking.mm",
    "android/NitroFoldable+autolinking.cmake",
  ]) {
    expect(existsSync(new URL(file, generated)), file).toBe(true);
  }
});

const whole = (preset: WindowLayoutPreset) => {
  const { windowSize } = mockWindowLayout(preset);
  return { x: 0, y: 0, width: windowSize.width, height: windowSize.height };
};
const split = (preset: WindowLayoutPreset, options = {}) =>
  foldSplitLayout(whole(preset), mockWindowLayout(preset), options);

describe("FoldAwareSplit layout", () => {
  test("book posture divides at the fold", () => {
    const layout = split("duoBook");
    expect(layout.mode).toBe("columns");
    expect(layout.reason).toBe("fold");
    expect(layout.primary).toEqual({ x: 0, y: 0, width: 455.5, height: 669 });
    // The 40-point fold band stays out of both panes.
    expect(layout.secondary).toEqual({ x: 495.5, y: 0, width: 455.5, height: 669 });
  });

  test("RTL puts the primary pane on the right while tabletop stays top first", () => {
    const book = mockWindowLayout("foldBook", { layoutDirection: "rtl" });
    const layout = foldSplitLayout(whole("foldBook"), book);
    expect(layout.primary.x).toBe(336.5);
    expect(layout.secondary.x).toBe(0);
    const tabletop = mockWindowLayout("foldTabletop", { layoutDirection: "rtl" });
    expect(foldSplitLayout(whole("foldTabletop"), tabletop).primary.y).toBe(0);
  });

  test("an open flat foldable still divides at the fold, matching the halves of the display", () => {
    expect(split("duoFlat").reason).toBe("fold");
    expect(split("foldFlat").primary.width).toBe(336.5);
  });

  test("tabletop stacks the panes above and below the fold", () => {
    for (const preset of ["duoTabletop", "foldTabletop", "flipTabletop"] as const) {
      const layout = split(preset);
      expect(layout.mode).toBe("rows");
      expect(layout.reason).toBe("tabletop");
      expect(layout.primary.y + layout.primary.height).toBeLessThanOrEqual(layout.fold!.y);
      expect(layout.secondary.y).toBeGreaterThanOrEqual(layout.fold!.y + layout.fold!.height);
    }
  });

  test("tabletop can be turned off and then falls back to the width", () => {
    expect(split("foldTabletop", { tabletop: false }).reason).toBe("wide");
  });

  test("a flat horizontal fold does not split the screen in two rows", () => {
    expect(split("flipFlat").mode).toBe("single");
  });

  test("closed and phone windows collapse to one pane and keep the other mounted at zero size", () => {
    for (const preset of ["duoClosed", "foldClosed", "phone"] as const) {
      const layout = split(preset);
      expect(layout.mode).toBe("single");
      expect(layout.secondaryHidden).toBe(true);
      expect(layout.primary.width).toBe(whole(preset).width);
    }
    expect(split("phone", { compactPane: "secondary" }).primaryHidden).toBe(true);
    expect(split("phone", { compactPane: "stack" }).mode).toBe("rows");
  });

  test("a physical hinge keeps its width out of both panes", () => {
    const layout = split("dualScreen");
    expect(layout.primary.width).toBe(540);
    expect(layout.secondary.x).toBe(574);
  });

  test("the gutter keeps content off a seamless crease", () => {
    const layout = split("foldBook", { foldGutter: 8 });
    expect(layout.primary.width).toBe(328.5);
    expect(layout.secondary.x).toBe(344.5);
  });

  test("a container that does not reach the fold uses the width rules", () => {
    const layout = mockWindowLayout("foldBook");
    const left = foldSplitLayout({ x: 0, y: 0, width: 330, height: 841 }, layout);
    expect(left.reason).toBe("compact");
  });

  test("fold coordinates are converted to the container", () => {
    const layout = mockWindowLayout("foldBook");
    const inset = foldSplitLayout({ x: 16, y: 40, width: 641, height: 760 }, layout);
    expect(inset.primary.width).toBe(320.5);
  });
});

describe("overlays", () => {
  test("nothing changes without a separating fold", () => {
    for (const preset of ["phone", "duoFlat", "foldClosed", "flipFlat"] as const) {
      expect(foldOverlayInsets(mockWindowLayout(preset))).toEqual({ top: 0, left: 0, bottom: 0, right: 0 });
    }
  });

  test("book posture keeps overlays on the leading half, or the half asked for", () => {
    const layout = mockWindowLayout("foldBook");
    expect(foldOverlayInsets(layout)).toEqual({ top: 0, left: 0, bottom: 0, right: 336.5 });
    expect(foldOverlayInsets(layout, "trailing")).toEqual({ top: 0, left: 336.5, bottom: 0, right: 0 });
  });

  test("overlays resolve logical sides in RTL and preserve physical top and bottom", () => {
    const book = mockWindowLayout("foldBook", { layoutDirection: "rtl" });
    expect(foldOverlayInsets(book, "leading").left).toBe(336.5);
    expect(foldOverlayInsets(book, "trailing").right).toBe(336.5);
    expect(foldOverlayInsets(book)).toEqual(foldOverlayInsets(book, "leading"));
    const tabletop = mockWindowLayout("foldTabletop", { layoutDirection: "rtl" });
    expect(foldOverlayInsets(tabletop, "top").bottom).toBe(336.5);
    expect(foldOverlayInsets(tabletop, "bottom").top).toBe(336.5);
  });

  test("tabletop keeps overlays on the flat lower half unless the top is asked for", () => {
    const layout = mockWindowLayout("flipTabletop");
    expect(foldOverlayInsets(layout)).toEqual({ top: 457.5, left: 0, bottom: 0, right: 0 });
    expect(foldOverlayInsets(layout, "top")).toEqual({ top: 0, left: 0, bottom: 457.5, right: 0 });
    expect(foldOverlayInsets(layout, "leading")).toEqual({ top: 0, left: 0, bottom: 457.5, right: 0 });
  });

  test("the overlay region narrows popovers to one half", () => {
    const region = foldOverlayRegion(mockWindowLayout("duoBook"));
    expect(region.width).toBe(455.5);
    expect(region.height).toBe(669);
  });

  test("toasts move onto the chosen half", () => {
    const avoid = foldOverlayInsets(mockWindowLayout("foldBook"));
    expect(resolveToastRegionLayout("bottom", 16, { left: 20, right: 20 }, undefined, avoid)).toEqual({
      left: 20,
      right: 356.5,
      bottom: 16,
    });
  });

  test("sheets rise no higher than the lower half in tabletop", () => {
    expect(foldSafeSheetDetents(mockWindowLayout("flipTabletop"), [0.25, 0.5, 1])).toEqual([0.25, 0.5]);
    expect(foldSafeSheetDetents(mockWindowLayout("phone"), [0.5, 1])).toEqual([0.5, 1]);
  });
});

describe("FoldSafeContainer padding", () => {
  test("keeps content on one half, inside the safe area", () => {
    const layout = mockWindowLayout("duoBook");
    const padding = foldSafePadding(whole("duoBook"), layout, {
      safeArea: { top: 24, left: 0, bottom: 20, right: 0 },
    });
    expect(padding).toEqual({ top: 24, left: 0, bottom: 20, right: 495.5 });
  });

  test("clears an occlusion at the nearest edge", () => {
    const layout = mockWindowLayout("duoClosed", { occlusions: [{ x: 180, y: 10, width: 106, height: 30 }] });
    expect(foldSafePadding(whole("duoClosed"), layout).top).toBe(40);
    expect(foldSafePadding(whole("duoClosed"), layout, { occlusions: false }).top).toBe(0);
  });
});

describe("adaptive grid and toolbar", () => {
  test("the undivided grid follows the width class", () => {
    expect(adaptiveColumns(mockWindowLayout("phone"))).toBe(2);
    expect(adaptiveColumns(mockWindowLayout("duoFlat"))).toBe(4);
    expect(adaptiveColumns(mockWindowLayout("duoFlat"), { expanded: 3 })).toBe(3);
    expect(adaptiveColumns(mockWindowLayout("foldClosed"), { compact: 1 })).toBe(1);
  });

  test("independent grids clear an asymmetric fold and its margins", () => {
    const [feature] = mockWindowState("foldBook").displayFeatures;
    const layout = mockWindowLayout("foldBook", {
      width: 800,
      displayFeatures: [{
        ...feature!,
        bounds: { x: 300, y: 0, width: 12, height: 841 },
        margins: { top: 0, left: 8, bottom: 0, right: 4 },
      }],
    });
    const [left, right] = adaptiveGridPanes(layout, { medium: 5 });
    expect(left).toEqual({ frame: { x: 0, y: 0, width: 292, height: 841 }, columns: 2 });
    expect(right).toEqual({ frame: { x: 316, y: 0, width: 484, height: 841 }, columns: 3 });
    expect(adaptiveGridPanes({ ...layout, layoutDirection: "rtl" }, { medium: 5 })).toEqual([right, left]);
    expect(adaptiveGridPanes(mockWindowLayout("phone"))).toEqual([{ frame: whole("phone"), columns: 2 }]);
  });

  test("the toolbar docks beside the iPhone Duo vertical bar and at the bottom elsewhere", () => {
    expect(toolbarDock(mockWindowLayout("duoClosed"))).toBe("right");
    expect(toolbarDock(mockWindowLayout("duoBook"))).toBe("right");
    expect(toolbarDock(mockWindowLayout("duoClosed", { verticalBarEdge: "leading" }))).toBe("left");
    expect(toolbarDock(mockWindowLayout("duoTabletop"))).toBe("bottom");
    expect(toolbarDock(mockWindowLayout("foldBook"))).toBe("bottom");
  });
});

describe("split navigator sidebar", () => {
  test("puts the divider on a vertical fold and leaves other windows alone", () => {
    expect(foldSidebarWidth(mockWindowLayout("duoFlat"))).toBe(455.5);
    expect(foldSidebarWidth(mockWindowLayout("foldBook"))).toBe(336.5);
    expect(foldSidebarWidth(mockWindowLayout("dualScreen"))).toBe(540);
    expect(foldSidebarWidth(mockWindowLayout("duoTabletop"))).toBeUndefined();
    expect(foldSidebarWidth(mockWindowLayout("phone"))).toBeUndefined();
    expect(foldSidebarWidth(mockWindowLayout("foldBook"), { minimum: 400 })).toBeUndefined();
  });
});

describe("non-foldable graceful degradation", () => {
  const unavailableWindow = mockWindowLayout("phone", {
    width: 0,
    height: 0,
    systemWidthClass: "unspecified",
  });

  test("foldSafePadding keeps trailing safe area insets while the window size is unavailable", () => {
    const frame = { x: 0, y: 100, width: 390, height: 640 };
    const safeArea = { top: 59, left: 0, bottom: 34, right: 24 };
    expect(foldSafePadding(frame, unavailableWindow, { safeArea })).toEqual({
      top: 0,
      left: 0,
      bottom: 34,
      right: 24,
    });
    expect(foldSafePadding({ x: 0, y: 0, width: 0, height: 0 }, unavailableWindow, { safeArea })).toEqual(safeArea);
  });

  test("all geometry helpers degrade cleanly on non-foldable phones, tablets and unavailable windows", () => {
    const tablet = mockWindowLayout("phone", { width: 1024, height: 768, systemWidthClass: "regular" });
    const tabletSplit = foldSplitLayout({ x: 0, y: 0, width: 1024, height: 768 }, tablet);
    expect(tabletSplit.mode).toBe("columns");
    expect(tabletSplit.reason).toBe("wide");
    expect(tabletSplit.fold).toBeUndefined();

    const fallbackSplit = foldSplitLayout({ x: 0, y: 0, width: 390, height: 700 }, unavailableWindow);
    expect(fallbackSplit.mode).toBe("single");
    expect(fallbackSplit.reason).toBe("compact");
    expect(fallbackSplit.primary).toEqual({ x: 0, y: 0, width: 390, height: 700 });
    expect(fallbackSplit.secondaryHidden).toBe(true);

    expect(foldOverlayInsets(unavailableWindow)).toEqual({ top: 0, left: 0, bottom: 0, right: 0 });
    expect(foldSafeSheetDetents(unavailableWindow, [0.4, 0.8, 1])).toEqual([0.4, 0.8, 1]);
    expect(adaptiveColumns(unavailableWindow)).toBe(2);
    expect(adaptiveGridPanes(unavailableWindow)).toEqual([{ frame: { x: 0, y: 0, width: 0, height: 0 }, columns: 2 }]);
    expect(toolbarDock(unavailableWindow)).toBe("bottom");
    expect(foldSidebarWidth(unavailableWindow)).toBeUndefined();
    expect(foldSidebarWidth(tablet)).toBeUndefined();
  });
});
