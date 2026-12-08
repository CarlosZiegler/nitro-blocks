import { expect, test } from "bun:test";
import {
  thinkingOrbBusy,
  thinkingOrbLevel,
  thinkingOrbSizes,
  thinkingOrbStage,
} from "../src/components/thinking-orb/primitive";

test("each status has its own stage, in the order the shader blends them", () => {
  expect(thinkingOrbStage("idle")).toBe(0);
  expect(thinkingOrbStage("thinking")).toBe(1);
  expect(thinkingOrbStage("speaking")).toBe(2);
});

test("only thinking is busy and only speaking follows the level", () => {
  expect(thinkingOrbBusy("thinking")).toBe(true);
  expect(thinkingOrbBusy("idle")).toBe(false);
  expect(thinkingOrbBusy("speaking")).toBe(false);
  expect(thinkingOrbLevel("speaking", 0.7)).toBe(0.7);
  expect(thinkingOrbLevel("thinking", 0.7)).toBe(0);
  expect(thinkingOrbLevel("idle", 0.7)).toBe(0);
});

test("sizes fit inline text, a message and an empty conversation", () => {
  expect(thinkingOrbSizes).toEqual({ sm: 20, md: 40, lg: 64 });
});
