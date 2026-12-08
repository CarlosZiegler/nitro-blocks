import { expect, test } from "bun:test";
import {
  GOOEY_MAX_COUNT,
  gooeyCount,
  gooeyIndex,
  gooeyIndicatorBox,
  gooeyStage,
  gooeyValueText,
} from "../src/components/gooey/primitive";

test("count and index stay inside the indicator", () => {
  expect(gooeyCount(undefined)).toBe(3);
  expect(gooeyCount(0)).toBe(1);
  expect(gooeyCount(4.4)).toBe(4);
  expect(gooeyCount(50)).toBe(GOOEY_MAX_COUNT);
  expect(gooeyIndex(undefined, 4)).toBe(0);
  expect(gooeyIndex(-3, 4)).toBe(0);
  expect(gooeyIndex(2.6, 4)).toBe(3);
  expect(gooeyIndex(9, 4)).toBe(3);
  expect(gooeyIndex(Number.NaN, 4)).toBe(0);
});

test("the box grows with the segments and fits the stretched selection", () => {
  const three = gooeyIndicatorBox(3, 8);
  const five = gooeyIndicatorBox(5, 8);
  expect(five.width).toBeGreaterThan(three.width);
  expect(three.height).toBe(24);
  // Last dot center plus the selection's half width stays inside.
  expect(three.width).toBeGreaterThanOrEqual(2 * 8 * 2.2 + 8 * 1.24);
});

test("the spoken position is language-neutral and the loader has its own stage", () => {
  expect(gooeyValueText(0, 5)).toBe("1/5");
  expect(gooeyValueText(4, 5)).toBe("5/5");
  expect(gooeyStage("indicator")).toBe(0);
  expect(gooeyStage("loader")).toBe(1);
});
