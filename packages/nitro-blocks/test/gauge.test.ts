import { expect, test } from "bun:test";
import {
  computeGaugeState,
  formatGaugeDisplay,
  formatGaugeSpoken,
  gaugePixels,
  gaugeShouldAnimate,
} from "../src/components/gauge/primitive";

test("gauge clamps a value and speaks it as a percent", () => {
  expect(computeGaugeState({ value: 64 })).toMatchObject({
    value: 64,
    ratio: 0.64,
    percent: 64,
    intent: "accent",
  });
  expect(formatGaugeSpoken(computeGaugeState({ value: 64 }))).toBe("64 percent");
  expect(formatGaugeDisplay(computeGaugeState({ value: 64 }))).toBe("64%");
  expect(computeGaugeState({ value: -5, min: 0, max: 10 })).toMatchObject({ value: 0, percent: 0 });
  expect(computeGaugeState({ value: 40, min: 0, max: 10, intent: "warning" })).toMatchObject({
    value: 10,
    percent: 100,
    intent: "warning",
  });
  expect(formatGaugeSpoken(computeGaugeState({ value: 1, min: 0, max: 2 }), (state) => `${state.value}`)).toBe("1");
});

test("gauge sizes are fixed and reduced motion never animates", () => {
  expect(gaugePixels("sm")).toBe(48);
  expect(gaugePixels("md")).toBe(84);
  expect(gaugePixels("lg")).toBe(120);
  expect(gaugeShouldAnimate(true, true)).toBe(false);
  expect(gaugeShouldAnimate(false, false)).toBe(false);
  expect(gaugeShouldAnimate(false)).toBe(true);
});

// Cover the Android view boundary while Android verification is compile-only.
test("the Android gauge exposes the target as progress and draws the indicator only above zero", async () => {
  const source = await Bun.file(new URL(
    "../android/src/main/java/com/margelo/nitro/uikit/gauge/HybridNativeGaugeView.kt",
    import.meta.url,
  )).text();

  expect(source).toContain("info.className = ProgressBar::class.java.name");
  expect(source).toMatch(/RANGE_TYPE_FLOAT,\s*0f,\s*1f,\s*appliedTarget \?: sweep,/);
  expect(source).toMatch(/if \(sweep > 0f\) \{\s*canvas\.drawArc\(oval, -90f, sweep \* 360f, false, arcPaint\)/);
});
