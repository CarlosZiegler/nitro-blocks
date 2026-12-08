import { afterEach, describe, expect, test } from "bun:test";
import {
  deriveWindowLayout,
  heightSizeClassFor,
  panesFor,
  widthSizeClassFor,
} from "../src/layout";
import {
  getHingeAngle,
  getWindowLayout,
  setWindowLayoutSource,
  subscribeHingeAngle,
  subscribeWindowLayout,
} from "../src/store";
import {
  emitMockHingeAngle,
  mockWindowLayout,
  mockWindowState,
  resetMockWindowLayout,
  setMockWindowLayout,
  windowLayoutPresets,
  type WindowLayoutPreset,
} from "../src/testing";

afterEach(() => resetMockWindowLayout());

describe("size classes", () => {
  test("follow the Android breakpoints", () => {
    expect([599, 600, 839, 840, 1199, 1200, 1599, 1600].map(widthSizeClassFor)).toEqual([
      "compact",
      "medium",
      "medium",
      "expanded",
      "expanded",
      "large",
      "large",
      "extraLarge",
    ]);
    expect([479, 480, 899, 900].map(heightSizeClassFor)).toEqual(["compact", "medium", "medium", "expanded"]);
  });

  test("iPhone Duo: the outer display is compact, the inner display expanded held wide and medium held tall", () => {
    expect(mockWindowLayout("duoClosed").widthSizeClass).toBe("compact");
    expect(mockWindowLayout("duoFlat").widthSizeClass).toBe("expanded");
    expect(mockWindowLayout("duoTabletop").widthSizeClass).toBe("medium");
  });

  test("an iOS compact size class wins over the width", () => {
    const layout = mockWindowLayout("phone", { width: 932, height: 430, systemWidthClass: "compact" });
    expect(layout.widthSizeClass).toBe("compact");
    expect(layout.heightSizeClass).toBe("compact");
    expect(layout.orientation).toBe("landscape");
  });
});

describe("posture", () => {
  const expected: Record<WindowLayoutPreset, string> = {
    phone: "flat",
    duoClosed: "closed",
    duoFlat: "flat",
    duoBook: "book",
    duoTabletop: "tabletop",
    foldClosed: "closed",
    foldFlat: "flat",
    foldBook: "book",
    foldTabletop: "tabletop",
    flipFlat: "flat",
    flipTabletop: "tabletop",
    dualScreen: "flat",
  };

  for (const [preset, posture] of Object.entries(expected)) {
    test(`${preset} is ${posture}`, () => {
      expect(mockWindowLayout(preset as WindowLayoutPreset).posture).toBe(posture as never);
    });
  }

  test("a hinge whose state is unknown and no fold in the window is unknown", () => {
    expect(mockWindowLayout("foldFlat", { displayFeatures: [], hingeStatus: "unknown" }).posture).toBe("unknown");
  });

  test("a fold along the window edge does not span it", () => {
    const state = mockWindowState("foldBook", { width: 336 });
    const layout = deriveWindowLayout(state);
    expect(layout.isSpanning).toBe(false);
    expect(layout.isSeparating).toBe(false);
    expect(layout.panes).toEqual([{ x: 0, y: 0, width: 336, height: 841 }]);
  });

  test("devices without a hinge are not foldable", () => {
    const layout = mockWindowLayout("phone");
    expect(layout.isFoldable).toBe(false);
    expect(layout.hinge).toBeUndefined();
    expect(layout.verticalBarEdge).toBe("unspecified");
  });
});

describe("panes", () => {
  test("the iPhone Duo fold band stays out of both pages", () => {
    expect(mockWindowLayout("duoBook").panes).toEqual([
      { x: 0, y: 0, width: 455.5, height: 669 },
      { x: 495.5, y: 0, width: 455.5, height: 669 },
    ]);
    expect(mockWindowLayout("duoTabletop").panes[1]).toEqual({ x: 0, y: 495.5, width: 669, height: 455.5 });
  });

  test("book splits left and right of the fold", () => {
    const layout = mockWindowLayout("foldBook");
    expect(layout.isSeparating).toBe(true);
    expect(layout.foldOrientation).toBe("vertical");
    expect(layout.panes).toEqual([
      { x: 0, y: 0, width: 336.5, height: 841 },
      { x: 336.5, y: 0, width: 336.5, height: 841 },
    ]);
  });

  test("tabletop splits above and below the fold", () => {
    const layout = mockWindowLayout("flipTabletop");
    expect(layout.panes).toEqual([
      { x: 0, y: 0, width: 412, height: 457.5 },
      { x: 0, y: 457.5, width: 412, height: 457.5 },
    ]);
  });

  test("a flat seamless fold leaves one pane", () => {
    expect(mockWindowLayout("foldFlat").panes).toHaveLength(1);
    expect(mockWindowLayout("foldFlat").hinge).toEqual({ x: 336.5, y: 0, width: 0, height: 841 });
  });

  test("a physical hinge separates while flat and its width stays out of both panes", () => {
    const layout = mockWindowLayout("dualScreen");
    expect(layout.isSeparating).toBe(true);
    expect(layout.occlusionType).toBe("full");
    expect(layout.panes).toEqual([
      { x: 0, y: 0, width: 540, height: 705 },
      { x: 574, y: 0, width: 540, height: 705 },
    ]);
  });

  test("system margins around the fold are kept clear", () => {
    const feature = {
      ...windowLayoutPresets.duoBook.displayFeatures[0]!,
      margins: { top: 0, left: 12, bottom: 0, right: 12 },
    };
    expect(panesFor(951, 669, feature)).toEqual([
      { x: 0, y: 0, width: 443.5, height: 669 },
      { x: 507.5, y: 0, width: 443.5, height: 669 },
    ]);
  });
});

describe("store", () => {
  test("reads synchronously and notifies once per real change", () => {
    const source = setMockWindowLayout("foldClosed");
    expect(getWindowLayout().posture).toBe("closed");
    let calls = 0;
    const stop = subscribeWindowLayout(() => calls++);
    expect(source.stateObservers).toBe(1);
    const before = getWindowLayout();
    source.setState(mockWindowState("foldClosed"));
    expect(calls).toBe(0);
    expect(getWindowLayout()).toBe(before);
    setMockWindowLayout("foldBook");
    expect(calls).toBe(1);
    expect(getWindowLayout().posture).toBe("book");
    stop();
    expect(source.stateObservers).toBe(0);
  });

  test("one native observer serves every subscriber", () => {
    const source = setMockWindowLayout("phone");
    const stops = [subscribeWindowLayout(() => {}), subscribeWindowLayout(() => {})];
    expect(source.stateObservers).toBe(1);
    for (const stop of stops) stop();
    expect(source.stateObservers).toBe(0);
  });

  test("the hinge angle stream runs only while someone listens", () => {
    const source = setMockWindowLayout("duoBook");
    expect(source.hingeObservers).toBe(0);
    const readings: number[] = [];
    const stop = subscribeHingeAngle(() => readings.push(getHingeAngle()?.angle ?? -1));
    expect(source.hingeObservers).toBe(1);
    emitMockHingeAngle(92);
    emitMockHingeAngle(92);
    emitMockHingeAngle(110);
    expect(readings).toEqual([92, 110]);
    stop();
    expect(source.hingeObservers).toBe(0);
  });

  test("without a native module the window is flat and empty", () => {
    const layout = getWindowLayout();
    expect(layout.posture).toBe("flat");
    expect(layout.isFoldable).toBe(false);
    expect(layout.isSpanning).toBe(false);
    expect(layout.isSeparating).toBe(false);
    expect(layout.hingeStatus).toBe("unknown");
    expect(layout.hinge).toBeUndefined();
    expect(layout.panes).toEqual([{ x: 0, y: 0, width: 0, height: 0 }]);
    expect(getHingeAngle()).toBeNull();
  });

  test("non-foldable phone and tablet windows degrade gracefully with no hinge", () => {
    setMockWindowLayout("phone");
    const phone = getWindowLayout();
    expect(phone.isFoldable).toBe(false);
    expect(phone.posture).toBe("flat");
    expect(phone.hingeStatus).toBe("unknown");
    expect(phone.isSpanning).toBe(false);
    expect(phone.isSeparating).toBe(false);
    expect(phone.hinge).toBeUndefined();
    expect(phone.panes).toEqual([{ x: 0, y: 0, width: 402, height: 874 }]);
    expect(getHingeAngle()).toBeNull();

    setMockWindowLayout("phone", { width: 1024, height: 768, systemWidthClass: "regular" });
    const tablet = getWindowLayout();
    expect(tablet.isFoldable).toBe(false);
    expect(tablet.posture).toBe("flat");
    expect(tablet.widthSizeClass).toBe("expanded");
    expect(tablet.heightSizeClass).toBe("medium");
    expect(tablet.panes).toEqual([{ x: 0, y: 0, width: 1024, height: 768 }]);
  });

  test("a throwing native source falls back to a flat window without crashing", () => {
    const broken = setMockWindowLayout("phone");
    broken.getState = () => {
      throw new Error("native module unavailable");
    };
    broken.observeState = () => {
      throw new Error("native module unavailable");
    };
    broken.getHingeAngle = () => {
      throw new Error("hinge unavailable");
    };
    broken.observeHingeAngle = () => {
      throw new Error("hinge unavailable");
    };
    resetMockWindowLayout();
    setWindowLayoutSource(broken);
    const stopLayout = subscribeWindowLayout(() => {});
    const stopAngle = subscribeHingeAngle(() => {});
    const layout = getWindowLayout();
    expect(layout.isFoldable).toBe(false);
    expect(layout.posture).toBe("flat");
    expect(getHingeAngle()).toBeNull();
    stopLayout();
    stopAngle();
  });
});
