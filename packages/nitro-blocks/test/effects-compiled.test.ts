import { afterEach, expect, test } from "bun:test";
import { createElement, type ReactNode } from "react";
import { compileForRenderTest, systemAccessibility } from "./compiled-renderer";

const { components, render, flush, nativeProps, nativeHosts } = await compileForRenderTest<{
  ThemeProvider: typeof import("../src/theme").ThemeProvider;
  BorderBeam: typeof import("../src/components/border-beam").BorderBeam;
  borderBeamPrimitive: typeof import("../src/components/border-beam").borderBeamPrimitive;
  ThinkingOrb: typeof import("../src/components/thinking-orb").ThinkingOrb;
  VoiceGlow: typeof import("../src/components/voice-glow").VoiceGlow;
  VoiceRing: typeof import("../src/components/voice-ring").VoiceRing;
  LiquidMetal: typeof import("../src/components/liquid-metal").LiquidMetal;
  GenerationLoader: typeof import("../src/components/generation-loader").GenerationLoader;
  Gooey: typeof import("../src/components/gooey").Gooey;
  gooeyPrimitive: typeof import("../src/components/gooey").gooeyPrimitive;
}>(`
  export { ThemeProvider } from "../src/theme";
  export { BorderBeam } from "../src/components/border-beam/border-beam";
  export { borderBeamPrimitive } from "../src/components/border-beam/primitive";
  export { ThinkingOrb } from "../src/components/thinking-orb/thinking-orb";
  export { VoiceGlow } from "../src/components/voice-glow/voice-glow";
  export { VoiceRing } from "../src/components/voice-ring/voice-ring";
  export { LiquidMetal } from "../src/components/liquid-metal/liquid-metal";
  export { GenerationLoader } from "../src/components/generation-loader/generation-loader";
  export { Gooey } from "../src/components/gooey/gooey";
  export { gooeyPrimitive } from "../src/components/gooey/primitive";
`);

const { ThemeProvider, BorderBeam, borderBeamPrimitive, ThinkingOrb, VoiceGlow, VoiceRing, LiquidMetal, GenerationLoader, Gooey, gooeyPrimitive } =
  components;

function themed(node: ReactNode, reducedMotion = false, scheme: "light" | "dark" = "light") {
  return createElement(ThemeProvider, { scheme, reducedMotion }, node);
}

const effect = (name: string) => nativeHosts("KitEffectView").find((props) => props.effect === name);

afterEach(() => {
  render(null);
  systemAccessibility.setReduceMotion(false);
});

test("a border beam animates while active and fades out through its controller", () => {
  const api = borderBeamPrimitive.createApi();
  render(themed(createElement(BorderBeam.Root, { api })));
  expect(effect("borderBeam")).toMatchObject({ animated: true, stage: 1, inset: 8, lineWidth: 1.5 });
  expect((effect("borderBeam")?.colors as unknown[]).length).toBe(4);

  expect(flush(() => api.current!.setActive(false))).toBe("accepted");
  expect(effect("borderBeam")).toMatchObject({ animated: false, stage: 0 });
  expect(api.current!.getState()).toEqual({ active: false, animated: false, reducedMotion: false });
});

test("a controlled border beam asks its owner, who may decline", () => {
  const api = borderBeamPrimitive.createApi();
  const requests: boolean[] = [];
  render(
    themed(
      createElement(BorderBeam.Root, {
        api,
        active: true,
        onActiveChange(next: boolean, details: { preventDefault(): void }) {
          requests.push(next);
          if (requests.length > 1) details.preventDefault();
        },
      }),
    ),
  );
  expect(flush(() => api.current!.setActive(false))).toBe("requested");
  expect(effect("borderBeam")?.stage).toBe(1);
  expect(flush(() => api.current!.setActive(false))).toBe("refused");
  expect(requests).toEqual([false, false]);
});

test("reduced motion stops every effect clock and snaps stage changes", () => {
  render(
    themed(
      [
        createElement(BorderBeam.Root, { key: "beam" }),
        createElement(ThinkingOrb.Root, { key: "orb", label: "Assistant", status: "thinking" }),
        createElement(VoiceGlow.Root, { key: "glow", level: 0.5 }),
        createElement(VoiceRing.Root, { key: "ring", label: "Voice", status: "listening", level: 0.5 }),
        createElement(LiquidMetal.Root, { key: "metal" }),
        createElement(GenerationLoader.Root, { key: "gen", label: "Lake" }),
        createElement(Gooey.Root, { key: "gooey", label: "Loading", variant: "loader" }),
      ],
      true,
    ),
  );
  const hosts = nativeHosts("KitEffectView");
  expect(hosts).toHaveLength(7);
  for (const host of hosts) {
    expect(host.animated).toBe(false);
    expect(host.transition ?? 0).toBe(0);
  }
  // The voice effects still follow the level: they stop travelling, not reacting.
  expect(effect("voiceGlow")?.level).toBe(0.5);
  expect(effect("voiceRing")?.level).toBe(0.5);
});

test("the system preference turning on with effects mounted stops them", () => {
  render(themed(createElement(ThinkingOrb.Root, { label: "Assistant", status: "thinking" })));
  expect(effect("orb")?.animated).toBe(true);
  flush(() => systemAccessibility.setReduceMotion(true));
  expect(effect("orb")?.animated).toBe(false);
});

test("a local reducedMotion false cannot restart motion the theme reduced, and paused stops the clock", () => {
  render(themed(createElement(VoiceRing.Root, { label: "Voice", reducedMotion: false }), true));
  expect(effect("voiceRing")?.animated).toBe(false);
  render(themed(createElement(VoiceRing.Root, { label: "Voice", paused: true })));
  expect(effect("voiceRing")?.animated).toBe(false);
});

test("the thinking orb maps status to its stage, busy semantics and the speaking level", () => {
  const orb = (status: string, level = 0.8) =>
    themed(createElement(ThinkingOrb.Root, { label: "Assistant", busyLabel: "Thinking", status, level }));
  render(orb("idle"));
  expect(effect("orb")).toMatchObject({ stage: 0, level: 0 });
  expect(nativeProps("KitSemantics", "Assistant")).toMatchObject({ role: "image", busy: false });

  render(orb("thinking"));
  expect(effect("orb")).toMatchObject({ stage: 1, level: 0 });
  expect(nativeProps("KitSemantics", "Assistant")).toMatchObject({ busy: true, busyLabel: "Thinking" });

  render(orb("speaking", 1.4));
  expect(effect("orb")).toMatchObject({ stage: 2, level: 1 });
  expect(nativeProps("KitSemantics", "Assistant")?.busy).toBe(false);
});

test("the voice glow and ring follow status and keep their envelope", () => {
  render(themed(createElement(VoiceGlow.Root, { level: -2, status: "processing", reach: 5, attack: 0.1 })));
  expect(effect("voiceGlow")).toMatchObject({ level: 0, stage: 1, extent: 1, attack: 0.1, release: 0.28, audioMode: "manual" });

  render(themed(createElement(VoiceRing.Root, { label: "Voice", busyLabel: "Working", status: "processing" })));
  expect(effect("voiceRing")).toMatchObject({ stage: 2, extent: 0.62, audioMode: "manual" });
  expect(nativeProps("KitSemantics", "Voice")).toMatchObject({ busy: true, busyLabel: "Working" });
});

test("voice effects pass playback audio source and manual frequency bands to the native host", () => {
  const playback = { mode: "playback" as const, source: "voice.m4a", playing: true, loop: true, channel: "narration" };
  render(
    themed([
      createElement(VoiceGlow.Root, { key: "glow", status: "listening", audioSource: playback }),
      createElement(VoiceRing.Root, { key: "ring", label: "Voice", status: "listening", audioSource: playback }),
      createElement(ThinkingOrb.Root, { key: "orb", label: "Assistant", status: "speaking", audioSource: playback }),
    ]),
  );
  expect(effect("voiceGlow")).toMatchObject({
    audioMode: "playback",
    audioSource: "voice.m4a",
    audioPlaying: true,
    audioLoop: true,
    audioChannel: "narration",
  });
  expect(effect("voiceRing")).toMatchObject({
    audioMode: "playback",
    audioSource: "voice.m4a",
    audioPlaying: true,
    audioChannel: "narration",
  });
  expect(effect("orb")).toMatchObject({
    audioMode: "playback",
    audioSource: "voice.m4a",
    audioPlaying: true,
    audioChannel: "narration",
  });

  // Manual bands clamp and ThinkingOrb clears them outside speaking.
  render(
    themed([
      createElement(VoiceGlow.Root, { key: "glow", bands: [-1, 0.25, 0.75, 2] }),
      createElement(ThinkingOrb.Root, { key: "orb", label: "Assistant", status: "thinking", bands: [0.5, 0.5, 0.5, 0.5], audioSource: playback }),
    ]),
  );
  expect(effect("voiceGlow")?.bands).toEqual([0, 0.25, 0.75, 1]);
  expect(effect("orb")?.bands).toEqual([]);
  expect(effect("orb")?.audioPlaying).toBe(false);
});

test("liquid metal follows the scheme and draws a ring for the border variant", () => {
  render(themed(createElement(LiquidMetal.Root, { variant: "border", tint: "#0054C6", borderWidth: 2 }), false, "dark"));
  expect(effect("liquidMetal")).toMatchObject({ stage: 1, dark: true, lineWidth: 2, colors: ["#0054C6"] });
  render(themed(createElement(LiquidMetal.Root, {})));
  expect(effect("liquidMetal")).toMatchObject({ stage: 0, dark: false, colors: ["#FFFFFF00"] });
});

test("the generation loader churns while generating and dissolves once complete", () => {
  const loader = (status: string, reduced = false) =>
    themed(createElement(GenerationLoader.Root, { label: "Lake", busyLabel: "Generating", status, cellSize: 100 }), reduced);
  render(loader("generating"));
  expect(effect("generation")).toMatchObject({ animated: true, stage: 0, extent: 32, transition: 1.1 });
  expect(nativeProps("KitSemantics", "Lake")).toMatchObject({ role: "image", busy: true });

  render(loader("complete"));
  expect(effect("generation")).toMatchObject({ animated: false, stage: 1 });
  expect(nativeProps("KitSemantics", "Lake")?.busy).toBe(false);

  render(loader("complete", true));
  expect(effect("generation")?.transition).toBe(0);
});

test("the gooey indicator clamps its segment and speaks a language-neutral position", () => {
  const api = gooeyPrimitive.createApi();
  render(themed(createElement(Gooey.Root, { label: "Step", count: 40, index: 99, api })));
  expect(effect("gooey")).toMatchObject({ count: 12, index: 11, stage: 0, animated: false });
  expect(nativeProps("KitSemantics", "Step")?.value).toBe("12/12");
  expect(api.current!.getState()).toMatchObject({ count: 12, index: 11, busy: false });

  render(themed(createElement(Gooey.Root, { label: "Step", count: 5, index: 1, valueText: "Step 2 of 5" })));
  expect(nativeProps("KitSemantics", "Step")?.value).toBe("Step 2 of 5");

  render(themed(createElement(Gooey.Root, { label: "Loading", variant: "loader", busyLabel: "Loading" })));
  expect(effect("gooey")).toMatchObject({ stage: 1, animated: true });
  expect(nativeProps("KitSemantics", "Loading")).toMatchObject({ busy: true, value: undefined });
});

test("the effect controller and Gooey palette stay stable across equivalent renders", () => {
  const api = gooeyPrimitive.createApi();
  const indicator = (index: number, colors: string[]) =>
    themed(createElement(Gooey.Root, { label: "Step", index, colors, api }));
  render(indicator(0, ["#123456"]));
  const controller = api.current!;
  const colors = effect("gooey")?.colors;
  expect(controller.getState().index).toBe(0);

  render(indicator(1, ["#123456"]));
  expect(api.current).toBe(controller);
  expect(controller.getState().index).toBe(1);
  expect(effect("gooey")?.colors).toBe(colors);

  render(indicator(1, ["#123456", "#654321"]));
  expect(effect("gooey")?.colors).toEqual(["#123456", "#654321", "#654321", "#654321"]);
});
