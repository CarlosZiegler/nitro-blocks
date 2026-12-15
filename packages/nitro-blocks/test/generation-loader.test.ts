import { expect, test } from "bun:test";
import {
  GENERATION_CELL_POINTS,
  GENERATION_REVEAL_SECONDS,
  generationCellSize,
  generationLoaderStage,
  generationRevealSeconds,
} from "../src/components/generation-loader/primitive";

test("complete dissolves the mosaic", () => {
  expect(generationLoaderStage("generating")).toBe(0);
  expect(generationLoaderStage("complete")).toBe(1);
});

test("reduced motion shows the result at once; invalid durations fall back", () => {
  expect(generationRevealSeconds(true, 2)).toBe(0);
  expect(generationRevealSeconds(false, 2)).toBe(2);
  expect(generationRevealSeconds(false, 0)).toBe(0);
  expect(generationRevealSeconds(false, undefined)).toBe(GENERATION_REVEAL_SECONDS);
  expect(generationRevealSeconds(false, -1)).toBe(GENERATION_REVEAL_SECONDS);
  expect(generationRevealSeconds(false, Number.NaN)).toBe(GENERATION_REVEAL_SECONDS);
});

test("cells stay between 4 and 32 points", () => {
  expect(generationCellSize(undefined)).toBe(GENERATION_CELL_POINTS);
  expect(generationCellSize(1)).toBe(4);
  expect(generationCellSize(12)).toBe(12);
  expect(generationCellSize(99)).toBe(32);
});
