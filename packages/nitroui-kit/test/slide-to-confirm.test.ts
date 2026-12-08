import { expect, test } from "bun:test";
import { canConfirmSlide, slideThreshold } from "../src/components/slide-to-confirm/primitive";

test("disallows repeated confirmation while pending or successful", () => {
  expect(slideThreshold(Infinity)).toBe(0.85);
  expect(slideThreshold(0)).toBe(0.5);
  expect(slideThreshold(1.2)).toBe(1);
  expect(canConfirmSlide("idle", true)).toBe(false);
  expect(canConfirmSlide("pending")).toBe(false);
  expect(canConfirmSlide("success")).toBe(false);
  expect(canConfirmSlide("error")).toBe(true);
});
