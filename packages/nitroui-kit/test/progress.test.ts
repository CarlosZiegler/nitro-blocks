import { expect, test } from "bun:test";
import {
  computeProgressState,
  createProgressAnnouncer,
  formatProgressValue,
  mergeProgressHostLayout,
  progressShouldAnimate,
} from "../src/components/progress/primitive";

test("progress computes clamped ratio, percentage, completion and indeterminate state", () => {
  expect(computeProgressState({ value: 50, min: 0, max: 100 })).toEqual({
    value: 50,
    min: 0,
    max: 100,
    ratio: 0.5,
    percent: 50,
    indeterminate: false,
    complete: false,
    busy: true,
    intent: "accent",
  });

  expect(computeProgressState({ value: -10, min: 0, max: 100 })).toMatchObject({
    value: 0,
    ratio: 0,
    percent: 0,
    complete: false,
  });

  expect(computeProgressState({ value: 140, min: 0, max: 100 })).toMatchObject({
    value: 100,
    ratio: 1,
    percent: 100,
    complete: true,
    busy: false,
  });

  expect(computeProgressState({ value: 15, min: 10, max: 20 })).toMatchObject({
    value: 15,
    ratio: 0.5,
    percent: 50,
  });

  expect(computeProgressState({ variant: "spinner", value: 40 })).toMatchObject({
    value: undefined,
    indeterminate: true,
    complete: false,
    busy: true,
  });

  expect(computeProgressState({ variant: "bar" })).toMatchObject({
    indeterminate: true,
    busy: true,
  });
});

test("progress announcer throttles intermediate updates and announces completion once", () => {
  let clock = 0;
  const announcer = createProgressAnnouncer({
    minIntervalMs: 1000,
    minDelta: 0.2,
    now: () => clock,
  });

  expect(announcer.shouldAnnounce(computeProgressState({ value: 10 }))).toBe(false);
  clock = 500;
  expect(announcer.shouldAnnounce(computeProgressState({ value: 40 }))).toBe(false);
  clock = 1000;
  expect(announcer.shouldAnnounce(computeProgressState({ value: 20 }))).toBe(false);
  expect(announcer.shouldAnnounce(computeProgressState({ value: 35 }))).toBe(true);
  clock = 1100;
  expect(announcer.shouldAnnounce(computeProgressState({ value: 100 }))).toBe(true);
  expect(announcer.shouldAnnounce(computeProgressState({ value: 100 }))).toBe(false);
  expect(announcer.shouldAnnounce(computeProgressState({ variant: "spinner" }))).toBe(false);
});

test("progress animation cannot override reduced motion", () => {
  expect(progressShouldAnimate(true, true)).toBe(false);
  expect(progressShouldAnimate(true, false)).toBe(false);
  expect(progressShouldAnimate(true)).toBe(false);
  expect(progressShouldAnimate(false, true)).toBe(true);
  expect(progressShouldAnimate(false, false)).toBe(false);
  expect(progressShouldAnimate(false)).toBe(true);
});

test("formatProgressValue formats determinate percent and supports custom formatters", () => {
  const half = computeProgressState({ value: 1, min: 0, max: 2 });
  expect(formatProgressValue(half)).toBe("50%");
  expect(formatProgressValue(half, (s) => `${s.value} of ${s.max}`)).toBe("1 of 2");
  expect(formatProgressValue(computeProgressState({ variant: "spinner" }))).toBe("");
  expect(computeProgressState({ value: 20, intent: "success" }).intent).toBe("success");
});

test("mergeProgressHostLayout preserves both track and nested indicator layouts", () => {
  expect(
    mergeProgressHostLayout({
      mode: "bar",
      trackStyleLayout: { height: 6 },
      indicatorStyleLayout: { marginHorizontal: 4 },
      trackLayout: { height: 12 },
      indicatorLayout: { width: 180 },
    }),
  ).toEqual({ height: 12, marginHorizontal: 4, width: 180 });

  expect(
    mergeProgressHostLayout({
      mode: "spinner",
      trackStyleLayout: { height: 6 },
      indicatorStyleLayout: { marginTop: 2 },
      trackLayout: undefined,
      indicatorLayout: { marginBottom: 4 },
    }),
  ).toEqual({ marginTop: 2, marginBottom: 4 });
});
