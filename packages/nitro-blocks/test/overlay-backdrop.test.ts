import { expect, test } from "bun:test";
import { createValueStore } from "../src/core/value-store";
import {
  presentationMotion,
  resolveOverlayBackdrop,
  type OverlayChangeDetails,
} from "../src/native/presentation/overlay-backdrop";
import { createOverlayController } from "../src/native/presentation/overlay-controller";
import { defaultTokens, resolveThemeTokens } from "../src/theme";

const light = resolveThemeTokens(defaultTokens.light);
const dark = resolveThemeTokens(defaultTokens.dark);
const settle = () => Promise.resolve("accepted" as const);

test("the default overlay keeps the theme's backdrop color in both schemes", () => {
  for (const tokens of [light, dark]) {
    const resolved = resolveOverlayBackdrop({}, tokens);
    expect(resolved.overlay).toBe("dim");
    expect(resolved.color).toBe(tokens.colors.backdrop.toUpperCase());
    expect(resolved.dismissOnPress).toBe(false);
  }
});

test("overlayOpacity replaces the dim alpha and tints a blur, clamped to 0…1", () => {
  const rgb = light.colors.backdrop.slice(1, 7).toUpperCase();
  expect(resolveOverlayBackdrop({ overlayOpacity: 0.5 }, light).color).toBe(`#${rgb}80`);
  expect(resolveOverlayBackdrop({ overlayOpacity: 3 }, light).color).toBe(`#${rgb}FF`);
  expect(resolveOverlayBackdrop({ overlayOpacity: Number.NaN }, light).color).toBe(light.colors.backdrop.toUpperCase());
  expect(resolveOverlayBackdrop({ overlay: "blur" }, light).color).toBe(`#${rgb}00`);
  expect(resolveOverlayBackdrop({ overlay: "blur", overlayOpacity: 0.2 }, light).color).toBe(`#${rgb}33`);
  expect(resolveOverlayBackdrop({ overlay: "none", overlayOpacity: 0.9 }, light).color).toBe(`#${rgb}00`);
});

test("a blur falls back to at least the theme's dim where the platform cannot blur", () => {
  const resolved = resolveOverlayBackdrop({ overlay: "blur", overlayBlur: { intensity: 4 } }, light);
  expect(resolved.fallbackColor).toBe(light.colors.backdrop.toUpperCase());
  expect(resolved.material).toBe("thin");
  expect(resolved.intensity).toBe(1);
  expect(resolveOverlayBackdrop({ overlayBlur: { material: "thick", intensity: -1 } }, light)).toMatchObject({
    material: "thick",
    intensity: 0,
  });
});

test("presentations enter on the snappy spring and exit faster, critically damped", () => {
  const motion = presentationMotion(light, false);
  expect(motion.enterDuration).toBe(light.motion.spring.snappy.duration);
  expect(motion.enterDampingRatio).toBe(light.motion.spring.snappy.dampingRatio);
  expect(motion.exitDuration).toBeLessThan(motion.enterDuration);
  expect(motion.exitDampingRatio).toBe(1);
  expect(motion.offset).toBe(light.motion.enterOffset);
  expect(motion.scale).toBeLessThan(1);
});

test("reduced motion crossfades: opacity only, no scale and no travel", () => {
  const motion = presentationMotion(light, true);
  expect(motion).toMatchObject({ reduced: true, scale: 1, offset: 0, enterDampingRatio: 1, exitDampingRatio: 1 });
  expect(motion.enterDuration).toBeGreaterThan(0);
});

test("a change carries its reason with its source, and leaves it out when none is given", () => {
  const seen: { value: boolean; details: OverlayChangeDetails }[] = [];
  const store = createValueStore<boolean>(() => ({ onValueChange: (value, details) => seen.push({ value, details }) }), false);
  expect(store.change(true, "user", "trigger")).toBe("accepted");
  expect(store.change(false, "api")).toBe("accepted");
  expect(seen[0].details).toMatchObject({ source: "user", reason: "trigger" });
  expect(seen[1].details.source).toBe("api");
  expect("reason" in seen[1].details).toBe(false);
});

test("overlay close requests report overlay, escape and cancel reasons, and can be refused", () => {
  const reasons: (string | undefined)[] = [];
  let refuse = false;
  const overlay = createOverlayController(
    () => ({
      defaultOpen: true,
      onOpenChange: (_open, details) => {
        reasons.push(details.reason);
        if (refuse) details.preventDefault();
      },
    }),
    settle,
    () => {},
  );
  overlay.mount();
  refuse = true;
  expect(overlay.close("user", "overlay")).toBe("refused");
  expect(overlay.read()).toBe(true);
  refuse = false;
  expect(overlay.close("user", "escape")).toBe("accepted");
  expect(overlay.open("user", "trigger")).toBe("accepted");
  expect(overlay.close("agent")).toBe("accepted");
  expect(reasons).toEqual(["overlay", "escape", "trigger", undefined]);
});
