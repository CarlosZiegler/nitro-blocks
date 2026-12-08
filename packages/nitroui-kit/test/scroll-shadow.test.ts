import { expect, test } from "bun:test";
import { scrollShadowEdges, scrollShadowPrimitive } from "../src/components/scroll-shadow/primitive";

test("scroll shadow has a root and its content", () => {
  expect([...scrollShadowPrimitive.parts]).toEqual(["root", "content"]);
});

test("auto fades only the edges that hide content, ramping over the fade size", () => {
  const metrics = { contentLength: 1000, viewportLength: 400 };
  expect(scrollShadowEdges("auto", 24, { ...metrics, offset: 0 })).toEqual({ start: 0, end: 1 });
  expect(scrollShadowEdges("auto", 24, { ...metrics, offset: 12 })).toEqual({ start: 0.5, end: 1 });
  expect(scrollShadowEdges("auto", 24, { ...metrics, offset: 300 })).toEqual({ start: 1, end: 1 });
  expect(scrollShadowEdges("auto", 24, { ...metrics, offset: 600 })).toEqual({ start: 1, end: 0 });
  // Rubber-banding past either end never fades below zero or above one.
  expect(scrollShadowEdges("auto", 24, { ...metrics, offset: -40 })).toEqual({ start: 0, end: 1 });
});

test("content that fits does not fade, and insets count as scrollable space", () => {
  expect(scrollShadowEdges("auto", 24, { offset: 0, contentLength: 300, viewportLength: 400 })).toEqual({
    start: 0,
    end: 0,
  });
  expect(
    scrollShadowEdges("auto", 24, { offset: -20, contentLength: 400, viewportLength: 400, insetStart: 20 }),
  ).toEqual({ start: 0, end: 0.8333333333333334 });
});

test("always and never fix both edges, and a zero size never fades", () => {
  const metrics = { offset: 0, contentLength: 100, viewportLength: 400 };
  expect(scrollShadowEdges("always", 24, metrics)).toEqual({ start: 1, end: 1 });
  expect(scrollShadowEdges("always", 0, metrics)).toEqual({ start: 0, end: 0 });
  expect(scrollShadowEdges("always", Infinity, metrics)).toEqual({ start: 0, end: 0 });
  expect(scrollShadowEdges("never", 24, { ...metrics, contentLength: 2000 })).toEqual({ start: 0, end: 0 });
  expect(scrollShadowEdges("auto", 0, { ...metrics, contentLength: 2000, offset: 50 })).toEqual({ start: 0, end: 0 });
});

test("short scroll ranges can partly fade both leading and trailing edges", () => {
  expect(scrollShadowEdges("auto", 24, { offset: 6, contentLength: 418, viewportLength: 400 })).toEqual({
    start: 0.25,
    end: 0.5,
  });
});
