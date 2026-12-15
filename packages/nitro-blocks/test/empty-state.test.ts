import { expect, test } from "bun:test";
import {
  emptyStateDescriptionLayout,
  emptyStateFallbackGlyph,
  emptyStateMetrics,
} from "../src/components/empty-state/primitive";

test("empty state copy shrinks to the card and the tile has a glyph off iOS", () => {
  expect(emptyStateDescriptionLayout()).toEqual({ width: "100%", maxWidth: 280, alignSelf: "center" });
  expect(emptyStateFallbackGlyph("tray")).toBe("∅");
  expect(emptyStateFallbackGlyph("star")).toBe("•");
});

test("empty state metrics shrink for the compact size", () => {
  const regular = emptyStateMetrics("regular");
  const compact = emptyStateMetrics("compact");
  expect(regular.tile).toBeGreaterThan(compact.tile);
  expect(regular.icon).toBeGreaterThan(compact.icon);
  expect(regular.title).toBe("title3");
  expect(compact.body).toBe("footnote");
});

test("the Android empty-state heading hides its visual text from accessibility", async () => {
  const source = await Bun.file(new URL("../src/components/empty-state/empty-state.tsx", import.meta.url)).text();
  expect(source).toMatch(
    /heading role="text" label=\{content\}[^\n]*>\s*\{Platform\.OS === "android" \? <Semantics accessibilityHidden>\{visual\}<\/Semantics>/,
  );
});
