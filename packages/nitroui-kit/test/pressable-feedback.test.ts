import { describe, expect, test } from "bun:test";
import type { ActionSource } from "../src/core";
import {
  feedbackFrames,
  minimumTargetLength,
  pressFrames,
  pressableFeedbackPrimitive,
  pressPressable,
  releaseFeedbackFrame,
  surfaceFeedback,
  surfaceFlexGrow,
} from "../src/components/pressable-feedback/primitive";
import { pressableFeedbackStyles } from "../src/components/pressable-feedback/styles";
import { defaultTokens, resolveThemeTokens, type ThemeTokens } from "../src/theme/tokens";

const tokens = defaultTokens.light;
const { motion, opacity } = tokens;

test("a pressable names its root and highlight parts", () => {
  expect(pressableFeedbackPrimitive.parts).toEqual(["root", "highlight"]);
});

test("Android target layout reserves a minimum without shrinking larger dimensions", () => {
  expect(minimumTargetLength(undefined, 44)).toBe(44);
  expect(minimumTargetLength(36, 44)).toBe(44);
  expect(minimumTargetLength(52, 44)).toBe(52);
  expect(minimumTargetLength("100%", 44)).toBe("100%");
});

test("horizontal Android flex leaves a sized surface centered inside its touch target", () => {
  const small = { minHeight: 36 };
  expect(surfaceFlexGrow(true, { flex: 1 }, small)).toBeUndefined();
  expect(surfaceFlexGrow(true, { flexGrow: 1 }, small)).toBeUndefined();
  expect(surfaceFlexGrow(true, { flex: 1, height: 52 }, small)).toBe(1);
  expect(surfaceFlexGrow(true, { flex: 1, minHeight: 52 }, small)).toBe(1);
  expect(surfaceFlexGrow(true, { flex: 1 }, undefined)).toBe(1);
  expect(surfaceFlexGrow(false, { flex: 1 }, small)).toBe(1);
  expect(surfaceFlexGrow(true, { height: 52 }, { height: 36 })).toBeUndefined();
});

test("glass is interactive only when enabled and motion is allowed", () => {
  expect(surfaceFeedback("scale", true, false, false)).toEqual({ interactive: true, look: "none" });
  expect(surfaceFeedback("scale", true, false, true)).toEqual({ interactive: false, look: "none" });
  expect(surfaceFeedback("scale", true, true, true)).toEqual({ interactive: false, look: "none" });
  const reduced = surfaceFeedback("scale", true, true, false);
  expect(reduced.interactive).toBe(false);
  expect(feedbackFrames(reduced.look, true, tokens)?.pressIn).toMatchObject({
    target: "host", property: "opacity", motion: { kind: "instant" },
  });
});

test("release restores the current disabled opacity and preserves other reset properties", () => {
  const dim = feedbackFrames("opacity", false, tokens)!;
  const scale = feedbackFrames("scale", false, tokens)!;
  expect(releaseFeedbackFrame(dim.pressOut, opacity.disabled)).toMatchObject({
    target: "host", property: "opacity", value: opacity.disabled,
  });
  expect(releaseFeedbackFrame(scale.pressOut, opacity.disabled)).toBe(scale.pressOut);
});

describe("pressPressable", () => {
  test("delivers one press with its source and respects cancellation", () => {
    const sources: ActionSource[] = [];
    const enabled = { disabled: false };
    expect(pressPressable(enabled, "user", (details) => sources.push(details.source))).toBe("accepted");
    expect(pressPressable(enabled, "agent", (details) => sources.push(details.source))).toBe("accepted");
    expect(pressPressable(enabled, "api", (details) => details.preventDefault())).toBe("refused");
    expect(sources).toEqual(["user", "agent"]);
  });

  test("refuses while disabled and reports a missing handler", () => {
    const fail = () => {
      throw new Error("Unexpected press");
    };
    expect(pressPressable({ disabled: true }, "user", fail)).toBe("disabled");
    expect(pressPressable({ disabled: false }, "agent", undefined)).toBe("unavailable");
  });

  test("the controller attaches, forwards and detaches", () => {
    const api = pressableFeedbackPrimitive.createApi();
    const sources: ActionSource[] = [];
    const detach = api.attach({
      press: (source = "api") => pressPressable({ disabled: false }, source, (d) => sources.push(d.source)),
      longPress: (source = "api") => pressPressable({ disabled: false }, source, undefined),
    });
    expect(api.current?.press()).toBe("accepted");
    expect(api.current?.longPress("agent")).toBe("unavailable");
    expect(sources).toEqual(["api"]);
    detach();
    expect(api.current).toBeUndefined();
  });
});

describe("feedbackFrames", () => {
  test("scale presses in quickly and springs back to rest", () => {
    const frames = feedbackFrames("scale", false, tokens);
    expect(frames?.pressIn).toEqual({
      target: "host",
      property: "scale",
      value: motion.pressedScale,
      motion: { kind: "timing", duration: motion.duration.pressIn },
    });
    expect(frames?.pressOut).toEqual({
      target: "host",
      property: "scale",
      value: 1,
      motion: {
        kind: "spring",
        duration: motion.spring.snappy.duration,
        dampingRatio: motion.spring.snappy.dampingRatio,
      },
    });
  });

  test("opacity dims at once and fades back to the resting opacity", () => {
    const frames = feedbackFrames("opacity", false, tokens, 0.8);
    expect(frames?.pressIn.value).toBeCloseTo(0.8 * motion.pressedOpacity);
    expect(frames?.pressIn.motion).toEqual({ kind: "instant" });
    expect(frames?.pressOut).toMatchObject({
      property: "opacity",
      value: 0.8,
      motion: { kind: "timing", duration: motion.duration.stateChange },
    });
  });

  test("highlight shows the layer at once and fades it out", () => {
    const frames = feedbackFrames("highlight", false, tokens);
    expect(frames?.pressIn).toEqual({
      target: "highlight",
      property: "opacity",
      value: motion.highlightOpacity,
      motion: { kind: "instant" },
    });
    expect(frames?.pressOut).toEqual({
      target: "highlight",
      property: "opacity",
      value: 0,
      motion: { kind: "timing", duration: motion.duration.stateChange },
    });
  });

  test("reduced motion turns every look into an instant dim of the host", () => {
    for (const look of ["scale", "opacity", "highlight"] as const) {
      const frames = feedbackFrames(look, true, tokens);
      expect(frames?.pressIn).toEqual({
        target: "host",
        property: "opacity",
        value: motion.pressedOpacity,
        motion: { kind: "instant" },
      });
      expect(frames?.pressOut).toEqual({
        target: "host",
        property: "opacity",
        value: 1,
        motion: { kind: "instant" },
      });
    }
  });

  test("none never animates", () => {
    expect(feedbackFrames("none", false, tokens)).toBeUndefined();
    expect(feedbackFrames("none", true, tokens)).toBeUndefined();
  });
});

describe("pressFrames", () => {
  test("a tinted scale press also fades the highlight in and out", () => {
    const frames = pressFrames("scale", false, tokens, 1, true)!;
    expect(frames.pressIn).toEqual([
      feedbackFrames("scale", false, tokens)!.pressIn,
      {
        target: "highlight",
        property: "opacity",
        value: motion.highlightOpacity,
        motion: { kind: "timing", duration: motion.duration.pressIn },
      },
    ]);
    expect(frames.pressOut).toEqual([
      feedbackFrames("scale", false, tokens)!.pressOut,
      {
        target: "highlight",
        property: "opacity",
        value: 0,
        motion: { kind: "timing", duration: motion.duration.stateChange },
      },
    ]);
  });

  test("without a tint, or under reduced motion, a press keeps its single look", () => {
    expect(pressFrames("scale", false, tokens)!.pressIn).toHaveLength(1);
    expect(pressFrames("opacity", false, tokens, 1, true)!.pressIn).toHaveLength(1);
    const reduced = pressFrames("scale", true, tokens, 0.5, true)!;
    expect(reduced.pressIn).toEqual([
      { target: "host", property: "opacity", value: 0.5 * motion.pressedOpacity, motion: { kind: "instant" } },
    ]);
    expect(reduced.pressOut).toEqual([
      { target: "host", property: "opacity", value: 0.5, motion: { kind: "instant" } },
    ]);
  });

  test("none never presses, tinted or not", () => {
    expect(pressFrames("none", false, tokens, 1, true)).toBeUndefined();
  });
});

test("the root dims only while disabled and the highlight uses the foreground", () => {
  const context = (disabled: boolean) => ({
    tokens,
    variant: "scale" as const,
    size: "content" as const,
    state: { disabled },
  });
  expect(pressableFeedbackStyles.root?.(context(false)).style?.opacity).toBe(1);
  expect(pressableFeedbackStyles.root?.(context(true)).style?.opacity).toBe(opacity.disabled);
  expect(pressableFeedbackStyles.highlight?.(context(false)).style?.background).toBe(
    tokens.colors.foreground,
  );
});

describe("pressed opacity precedence between motion.pressedOpacity and opacity.pressed", () => {
  const base = defaultTokens.light;
  const theme = (pressedOpacity: number | undefined, pressed: number): ThemeTokens => ({
    ...base,
    motion: { ...base.motion, pressedOpacity: pressedOpacity as number },
    opacity: { ...base.opacity, pressed },
  });
  // Every look dims with Reduce Motion; the opacity look also dims without it.
  const dims = (tokens: ThemeTokens) => {
    const resolved = resolveThemeTokens(tokens);
    return [
      feedbackFrames("opacity", false, resolved)!.pressIn.value,
      feedbackFrames("scale", true, resolved)!.pressIn.value,
      feedbackFrames("highlight", true, resolved)!.pressIn.value,
    ];
  };

  test.each([
    ["only opacity.pressed is customised, the motion field left out", undefined, 0.5, 0.5],
    ["only opacity.pressed is customised, the motion field at the default it was spread from", 0.7, 0.5, 0.5],
    ["both are customised, motion.pressedOpacity wins", 0.4, 0.5, 0.4],
    ["only motion.pressedOpacity is customised", 0.4, 0.7, 0.4],
  ] as const)("%s", (_, own, legacy, expected) => {
    const resolved = resolveThemeTokens(theme(own, legacy));
    expect(resolved.motion.pressedOpacity).toBe(expected);
    expect(resolved.opacity.pressed).toBe(expected);
    for (const value of dims(theme(own, legacy))) expect(value).toBeCloseTo(expected);
  });

  test("a theme that customises neither keeps the default", () => {
    const resolved = resolveThemeTokens(base);
    expect(resolved.motion.pressedOpacity).toBe(0.7);
    expect(resolved.opacity.pressed).toBe(0.7);
  });
});
