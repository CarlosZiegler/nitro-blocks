import { expect, test } from "bun:test";
import { VOICE_RING_RADIUS, voiceRingBusy, voiceRingMetrics, voiceRingStage } from "../src/components/voice-ring/primitive";

test("each status has its own stage and only processing is busy", () => {
  expect([voiceRingStage("idle"), voiceRingStage("listening"), voiceRingStage("processing")]).toEqual([0, 1, 2]);
  expect(voiceRingBusy("processing")).toBe(true);
  expect(voiceRingBusy("listening")).toBe(false);
  expect(voiceRingBusy("idle")).toBe(false);
});

test("the ring leaves room for its glow and bend inside the box", () => {
  expect(VOICE_RING_RADIUS).toBeLessThan(0.75);
  expect(voiceRingMetrics.sm.size).toBeGreaterThanOrEqual(44);
  expect(voiceRingMetrics.lg.line).toBeGreaterThan(voiceRingMetrics.sm.line);
});
