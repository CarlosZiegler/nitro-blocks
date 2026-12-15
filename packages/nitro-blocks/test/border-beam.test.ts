import { expect, test } from "bun:test";
import { borderBeamAnimates, borderBeamMetrics, borderBeamStage } from "../src/components/border-beam/primitive";

test("an inactive beam fades out and stops its clock", () => {
  expect(borderBeamStage(true)).toBe(1);
  expect(borderBeamStage(false)).toBe(0);
  expect(borderBeamAnimates(true, true)).toBe(true);
  expect(borderBeamAnimates(false, true)).toBe(false);
  expect(borderBeamAnimates(true, false)).toBe(false);
});

test("larger beams are longer, thicker and bleed further", () => {
  const { sm, md, lg } = borderBeamMetrics;
  expect(sm.line < md.line && md.line < lg.line).toBe(true);
  expect(sm.length < md.length && md.length < lg.length).toBe(true);
  expect(sm.bleed < md.bleed && md.bleed < lg.bleed).toBe(true);
  for (const size of [sm, md, lg]) expect(size.length).toBeLessThan(0.9);
});
