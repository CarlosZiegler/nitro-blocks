import { expect, test } from "bun:test";
import { voiceGlowReach, voiceGlowStage } from "../src/components/voice-glow/primitive";

test("processing gathers the glow; listening follows the level", () => {
  expect(voiceGlowStage("listening")).toBe(0);
  expect(voiceGlowStage("processing")).toBe(1);
});

test("the reach stays between a tenth and the whole height", () => {
  expect(voiceGlowReach(undefined)).toBe(0.6);
  expect(voiceGlowReach(Number.NaN)).toBe(0.6);
  expect(voiceGlowReach(0)).toBe(0.1);
  expect(voiceGlowReach(0.45)).toBe(0.45);
  expect(voiceGlowReach(4)).toBe(1);
});
