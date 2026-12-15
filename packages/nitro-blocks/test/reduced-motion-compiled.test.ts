import { afterEach, expect, test } from "bun:test";
import { createElement, type ReactNode } from "react";
import { compileForRenderTest, systemAccessibility } from "./compiled-renderer";

const { components, render, flush, nativeProps } = await compileForRenderTest<{
  ThemeProvider: typeof import("../src/theme").ThemeProvider;
  Card: typeof import("../src/components/card").Card;
  Skeleton: typeof import("../src/components/skeleton").Skeleton;
  Progress: typeof import("../src/components/progress").Progress;
  Gauge: typeof import("../src/components/gauge").Gauge;
  Switch: typeof import("../src/components/switch").Switch;
}>(`
  export { ThemeProvider } from "../src/theme";
  export { Card } from "../src/components/card/card";
  export { Skeleton } from "../src/components/skeleton/skeleton";
  export { Progress } from "../src/components/progress/progress";
  export { Gauge } from "../src/components/gauge/gauge";
  export { Switch } from "../src/components/switch/switch";
`);

const { ThemeProvider, Card, Skeleton, Progress, Gauge, Switch } = components;

function screen(reducedMotion?: boolean, skeletonMotion?: boolean): ReactNode {
  return createElement(
    ThemeProvider,
    { scheme: "light", reducedMotion },
    createElement(Card.Root, { label: "Open account", onPress() {} }),
    createElement(Skeleton.Root, {
      label: "Loading balance",
      reducedMotion: skeletonMotion,
      animation: "shimmer",
    }),
    createElement(Skeleton.Root, { label: "Loading pulse", animation: "pulse" }),
    createElement(Progress.Root, { label: "Upload", value: 40 }),
    createElement(Gauge.Root, { label: "Budget", value: 40 }),
    createElement(Switch.Root, { label: "Wi-Fi", defaultValue: false }),
  );
}

function motion() {
  return {
    release: nativeProps("KitSemantics", "Open account")?.releaseDuration,
    pressedOpacity: nativeProps("KitSemantics", "Open account")?.pressedOpacity,
    pressScale: nativeProps("KitPressScale")?.animated,
    shimmer: nativeProps("KitShimmerView")?.animating,
    pulse: nativeProps("KitSkeletonPulse")?.animating,
    progress: nativeProps("KitProgressView")?.animating,
    gauge: nativeProps("KitGaugeView")?.animating,
    switchThumb: nativeProps("KitSwitch")?.animated,
  };
}

afterEach(() => {
  render(null);
  systemAccessibility.setReduceMotion(false);
});

test("turning the system preference on with a screen open stops every host's motion", () => {
  render(screen());
  // With motion the card only scales; its text is never dimmed. Reduced motion swaps the scale
  // for the dim.
  expect(motion()).toEqual({
    release: 0.15,
    pressedOpacity: 1,
    pressScale: true,
    shimmer: true,
    pulse: true,
    progress: true,
    gauge: true,
    switchThumb: true,
  });

  flush(() => systemAccessibility.setReduceMotion(true));
  expect(motion()).toEqual({
    release: 0,
    pressedOpacity: 0.7,
    pressScale: false,
    shimmer: undefined,
    pulse: undefined,
    progress: false,
    gauge: false,
    switchThumb: false,
  });

  flush(() => systemAccessibility.setReduceMotion(false));
  expect(motion().shimmer).toBe(true);
  expect(motion().pulse).toBe(true);
  expect(motion().release).toBe(0.15);
});

test("the app can ask for reduced motion, but a local false cannot undo the system's", () => {
  render(screen(true));
  expect(motion().pressScale).toBe(false);
  expect(motion().shimmer).toBeUndefined();
  expect(motion().pulse).toBeUndefined();
  expect(motion().switchThumb).toBe(false);

  render(null);
  systemAccessibility.setReduceMotion(true);
  render(screen(false, false));
  expect(motion().release).toBe(0);
  expect(motion().shimmer).toBeUndefined();
  expect(motion().pulse).toBeUndefined();
});

test("an isolated skeleton can still ask for more reduction than the theme", () => {
  render(screen(false, true));
  expect(motion().shimmer).toBeUndefined();
  expect(motion().pulse).toBe(true);
  expect(motion().pressScale).toBe(true);
});

test("native hosts take their timing from the theme's motion intents", () => {
  render(screen());
  expect(nativeProps("KitPressScale")).toMatchObject({
    pressedScale: 0.97,
    pressInDuration: 0.08,
    releaseDuration: 0.3,
    releaseDampingRatio: 0.86,
  });
  expect(nativeProps("KitShimmerView")?.cycleDuration).toBe(1.15);
  expect(nativeProps("KitSkeletonPulse")?.cycleDuration).toBe(1.15);
  expect(nativeProps("KitSemantics", "Open account")?.releaseDuration).toBe(0.15);
});
