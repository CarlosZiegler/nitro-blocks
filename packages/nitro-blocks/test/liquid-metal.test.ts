import { expect, test } from "bun:test";
import { LIQUID_METAL_UNTINTED, liquidMetalStage } from "../src/components/liquid-metal/primitive";

test("the border variant draws a ring and an untinted surface carries no color cast", () => {
  expect(liquidMetalStage("fill")).toBe(0);
  expect(liquidMetalStage("border")).toBe(1);
  expect(LIQUID_METAL_UNTINTED.endsWith("00")).toBe(true);
});
