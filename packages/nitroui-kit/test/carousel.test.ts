import { expect, test } from "bun:test";
import { resolvePartStyle } from "../src/parts";
import { defaultTokens } from "../src/theme/tokens";
import { createIndexValue, dotWindow, neighborPage } from "../src/components/carousel/page-indicator-model";
import {
  carouselDetails,
  carouselGeometry,
  carouselValueText,
  defaultPositionLabel,
  initialVirtual,
  isCarouselIndex,
  itemStart,
  MAX_LOOP_LENGTH,
  mountedRange,
  nearestVirtual,
  realIndex,
  resolveItemWidth,
  snapOffset,
  stepIndex,
  visibleRange,
} from "../src/components/carousel/primitive";
import { carouselStyles, pageIndicatorMetrics, pageIndicatorStyles, pageIndicatorWidth, withAlpha } from "../src/components/carousel/styles";
import type { CarouselChangeReason } from "../src/components/carousel/primitive";
import type { ActionSource } from "../src/core";

const tokens = defaultTokens.light;

test("item widths resolve from points or a share of the viewport and never exceed it", () => {
  expect(resolveItemWidth(240, 390)).toBe(240);
  expect(resolveItemWidth("80%", 400)).toBe(320);
  expect(resolveItemWidth(900, 390)).toBe(390);
  expect(resolveItemWidth("abc%" as `${number}%`, 300)).toBe(300);
});

test("centered items rest with their center on the viewport center and the ends clamp", () => {
  const geometry = carouselGeometry({ widths: [300, 300, 300], gap: 10, viewport: 400, align: "center", inset: 0, loop: false });
  // A 50 pt peek on each side of the first item.
  expect(geometry.base).toBe(50);
  expect(geometry.snapOffsets).toEqual([0, 310, 620]);
  expect(geometry.contentLength).toBe(50 + 920 + 50);
  expect(geometry.virtualCount).toBe(3);
  expect(itemStart(geometry, 1)).toBe(360);
  expect(snapOffset(geometry, 2)).toBe(620);
});

test("start-aligned items rest at the inset and the last ones clamp to the end", () => {
  const geometry = carouselGeometry({ widths: [150, 150, 150, 150], gap: 10, viewport: 390, align: "start", inset: 16, loop: false });
  const max = geometry.contentLength - 390;
  expect(geometry.snapOffsets[0]).toBe(0);
  expect(geometry.snapOffsets[1]).toBe(160);
  expect(geometry.snapOffsets[3]).toBe(max);
  expect(geometry.snapOffsets[2]).toBeLessThanOrEqual(max);
});

test("variable widths keep each resting offset centered on its own item", () => {
  const geometry = carouselGeometry({ widths: [200, 120, 260], gap: 8, viewport: 320, align: "center", inset: 0, loop: false });
  for (const [index, width] of [200, 120, 260].entries()) {
    const center = itemStart(geometry, index) + width / 2;
    const resting = Math.min(Math.max(center - 160, 0), geometry.contentLength - 320);
    expect(geometry.snapOffsets[index]).toBeCloseTo(resting, 6);
  }
});

test("a loop repeats the items in an odd number of cycles and starts in the middle one", () => {
  const geometry = carouselGeometry({ widths: [300, 300, 300], gap: 10, viewport: 400, align: "center", inset: 0, loop: true });
  expect(geometry.cycleLength).toBe(930);
  expect(geometry.cycles % 2).toBe(1);
  expect(geometry.cycles).toBeGreaterThanOrEqual(3);
  expect(geometry.cycles * geometry.cycleLength).toBeLessThanOrEqual(MAX_LOOP_LENGTH);
  const start = initialVirtual(geometry, 1);
  expect(realIndex(start, 3)).toBe(1);
  expect(Math.floor(start / 3)).toBe(Math.floor(geometry.cycles / 2));
  // Resting offsets advance by one cycle per repetition.
  expect(snapOffset(geometry, start + 3) - snapOffset(geometry, start)).toBe(930);
  // A single item never loops.
  expect(carouselGeometry({ widths: [300], gap: 10, viewport: 400, align: "center", inset: 0, loop: true }).cycles).toBe(1);
});

test("an empty or unmeasured strip has no items to place", () => {
  expect(carouselGeometry({ widths: [], gap: 8, viewport: 400, align: "center", inset: 0, loop: false }).virtualCount).toBe(0);
  expect(carouselGeometry({ widths: [100], gap: 8, viewport: 0, align: "center", inset: 0, loop: false }).virtualCount).toBe(0);
});

test("moves in a loop take the short way round unless a direction is forced", () => {
  const geometry = { count: 5, cycles: 101, virtualCount: 505 };
  const current = 250; // item 0
  expect(nearestVirtual(geometry, current, 4)).toBe(249);
  expect(nearestVirtual(geometry, current, 2)).toBe(252);
  expect(nearestVirtual(geometry, current, 4, 1)).toBe(254);
  expect(nearestVirtual(geometry, current, 1, -1)).toBe(246);
  // Without a loop the item index is the strip index.
  expect(nearestVirtual({ count: 5, cycles: 1, virtualCount: 5 }, 0, 4)).toBe(4);
});

test("next and previous stop at the ends unless the strip loops", () => {
  expect(stepIndex(0, -1, 3, false)).toBeUndefined();
  expect(stepIndex(2, 1, 3, false)).toBeUndefined();
  expect(stepIndex(2, 1, 3, true)).toBe(0);
  expect(stepIndex(0, -1, 3, true)).toBe(2);
  expect(stepIndex(0, 1, 1, true)).toBeUndefined();
  expect(neighborPage(4, 1, 5, true)).toBe(0);
  expect(neighborPage(4, 1, 5, false)).toBeUndefined();
});

test("only the items near the viewport are mounted", () => {
  const geometry = carouselGeometry({
    widths: Array.from({ length: 10_000 }, () => 300),
    gap: 10,
    viewport: 400,
    align: "center",
    inset: 0,
    loop: false,
  });
  const visible = visibleRange(geometry, snapOffset(geometry, 5000));
  expect(visible[0]).toBeLessThanOrEqual(5000);
  expect(visible[1]).toBeGreaterThanOrEqual(5000);
  expect(visible[1] - visible[0]).toBeLessThanOrEqual(4);
  const [first, last] = mountedRange(visible, 2, geometry.virtualCount);
  expect(last - first + 1).toBeLessThanOrEqual(9);
  expect(mountedRange([0, 1], 2, 3)).toEqual([0, 2]);
  expect(mountedRange([0, 0], 2, 0)).toEqual([0, -1]);
});

test("index changes carry the reason next to the source and can be declined", () => {
  const seen: Array<[number, ActionSource, CarouselChangeReason]> = [];
  let owner: number | undefined;
  let decline = false;
  const model = createIndexValue(() => ({
    count: 4,
    value: owner,
    onValueChange: (index, details) => {
      seen.push([index, details.source, details.reason]);
      if (decline) details.preventDefault();
    },
  }));
  expect(model.change(2, "user", "swipe")).toBe("accepted");
  expect(model.get()).toBe(2);
  expect(model.change(9, "api", "command")).toBe("unavailable");
  decline = true;
  expect(model.change(3, "agent", "command")).toBe("refused");
  expect(model.get()).toBe(2);
  decline = false;
  owner = 1;
  expect(model.change(3, "user", "autoplay")).toBe("requested");
  expect(seen).toEqual([
    [2, "user", "swipe"],
    [3, "agent", "command"],
    [3, "user", "autoplay"],
  ]);
  const details = carouselDetails("user", "indicator");
  expect(details.reason).toBe("indicator");
  details.preventDefault();
  expect(details.defaultPrevented).toBe(true);
});

test("an uncontrolled index stays inside the items when the data shrinks", () => {
  let count = 5;
  const model = createIndexValue(() => ({ count, defaultValue: 4 }));
  count = 2;
  model.reconcile();
  expect(model.get()).toBe(1);
  expect(createIndexValue(() => ({ count: 0 })).change(0, "user", "swipe")).toBe("unavailable");
});

test("the dot window follows the selection and shrinks its outer dots", () => {
  expect(dotWindow(0, 3, 7)).toEqual({ first: 0, scales: [1, 1, 1] });
  const middle = dotWindow(10, 20, 7);
  expect(middle.first).toBe(7);
  expect(middle.scales[0]).toBe(0.5);
  expect(middle.scales[6]).toBe(0.5);
  expect(middle.scales[3]).toBe(1);
  const start = dotWindow(0, 20, 7);
  expect(start.first).toBe(0);
  expect(start.scales[0]).toBe(1);
  expect(start.scales[6]).toBe(0.5);
});

test("the indicator is as wide as its visible dots plus the stretched pill", () => {
  const md = pageIndicatorMetrics.md;
  expect(pageIndicatorWidth(5, 7, "dots", md)).toBe(5 * 8 + 4 * 8);
  expect(pageIndicatorWidth(5, 7, "stretch", md)).toBe(5 * 8 + 4 * 8 + 14);
  expect(pageIndicatorWidth(20, 7, "dots", md)).toBe(7 * 8 + 6 * 8);
  expect(pageIndicatorWidth(0, 7, "stretch", md)).toBe(0);
});

test("styles resolve semantic colors with an alpha for inactive dots and keep a 44 pt target", () => {
  expect(withAlpha("#6F5E55", 0.5)).toBe("#6F5E5580");
  expect(withAlpha("rgba(0,0,0,1)", 0.5)).toBe("rgba(0,0,0,1)");
  const state = { index: 0, count: 3, disabled: false };
  const root = resolvePartStyle("root", { tokens, variant: "stretch", size: "md", state }, pageIndicatorStyles, undefined);
  expect(root.layout?.height).toBe(44);
  const active = resolvePartStyle("activeDot", { tokens, variant: "stretch", size: "md", state }, pageIndicatorStyles, undefined);
  expect(active.layout?.width).toBe(22);
  expect(active.style?.background).toBe(tokens.colors.foreground);
  const item = resolvePartStyle(
    "item",
    { tokens, variant: "default", size: "md", state: { index: 0, count: 3, disabled: true, playing: false, selected: false } },
    carouselStyles,
    undefined,
  );
  expect(item.style?.opacity).toBe(tokens.opacity.disabled);
});

test("the spoken value joins the item name and its position", () => {
  expect(defaultPositionLabel(2, 5)).toBe("2 / 5");
  expect(carouselValueText("Lisbon", "2 of 5")).toBe("Lisbon, 2 of 5");
  expect(carouselValueText(undefined, "2 of 5")).toBe("2 of 5");
  expect(isCarouselIndex(2)).toBe(true);
  expect(isCarouselIndex(-1)).toBe(false);
  expect(isCarouselIndex(1.5)).toBe(false);
});
