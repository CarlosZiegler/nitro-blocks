import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  effectAnimates,
  effectColors,
  positive,
  resolveVoiceAudioSource,
  unit,
  voiceBands,
  voiceEnvelope,
} from "../src/native/effects/model";
import { agslFromMetal, effects, kotlinSource, readSources } from "../scripts/effect-shaders";
import { lightChart, lightColors } from "../src/theme";

test("tones resolve to four theme colors and a custom list repeats its last color", () => {
  expect(effectColors(lightColors, lightChart, "accent")).toEqual([
    lightColors.accent,
    lightColors.accentSoftForeground,
    lightColors.accent,
    lightColors.accentSoft,
  ]);
  expect(effectColors(lightColors, lightChart, "neutral")).toEqual([
    lightColors.foreground,
    lightColors.muted,
    lightColors.foreground,
    lightColors.muted,
  ]);
  expect(effectColors(lightColors, lightChart, "spectrum")).toEqual([
    lightChart.series[0],
    lightChart.series[3],
    lightChart.series[4],
    lightChart.series[2],
  ]);
  expect(effectColors(lightColors, lightChart, "accent", ["#111111", "#222222"])).toEqual([
    "#111111",
    "#222222",
    "#222222",
    "#222222",
  ]);
  // More than four colors keep the first four; an empty list falls back to the tone.
  expect(effectColors(lightColors, lightChart, "accent", ["#1", "#2", "#3", "#4", "#5"])).toEqual(["#1", "#2", "#3", "#4"]);
  expect(effectColors(lightColors, lightChart, "neutral", [])[0]).toBe(lightColors.foreground);
});

test("the clock runs only when motion is allowed and the owner has not paused it", () => {
  expect(effectAnimates(false)).toBe(true);
  expect(effectAnimates(true)).toBe(false);
  expect(effectAnimates(false, true)).toBe(false);
  expect(effectAnimates(true, true)).toBe(false);
});

test("levels, strengths and multipliers are clamped before they reach the shader", () => {
  expect(unit(-1)).toBe(0);
  expect(unit(0.4)).toBe(0.4);
  expect(unit(3)).toBe(1);
  expect(unit(Number.NaN)).toBe(0);
  expect(unit(undefined)).toBe(0);
  expect(positive(undefined)).toBe(1);
  expect(positive(0)).toBe(1);
  expect(positive(-2)).toBe(1);
  expect(positive(Number.POSITIVE_INFINITY)).toBe(1);
  expect(positive(1.5)).toBe(1.5);
});

test("the voice envelope keeps valid attack and release and replaces the rest", () => {
  expect(voiceEnvelope(undefined, undefined)).toEqual({ attack: 0.06, release: 0.28 });
  expect(voiceEnvelope(0, 1)).toEqual({ attack: 0, release: 1 });
  expect(voiceEnvelope(-1, Number.NaN)).toEqual({ attack: 0.06, release: 0.28 });
});

test("voice frequency bands clamp to 0..1 and audio sources resolve cleanly", () => {
  expect(voiceBands(undefined)).toEqual([]);
  expect(voiceBands([])).toEqual([]);
  expect(voiceBands([-0.2, 0.4, 0.8, 1.5])).toEqual([0, 0.4, 0.8, 1]);
  expect(voiceBands([0.2, 0.7])).toEqual([0.2, 0.7, 0.7, 0.7]);

  expect(resolveVoiceAudioSource(undefined)).toEqual({
    audioMode: "manual",
    audioSource: "",
    audioPlaying: false,
    audioLoop: false,
    audioChannel: "",
    onAudioState: undefined,
  });
  expect(resolveVoiceAudioSource({ mode: "playback", source: "   " })).toMatchObject({
    audioMode: "manual",
    audioPlaying: false,
  });
  expect(
    resolveVoiceAudioSource({ mode: "playback", source: "voice.m4a", loop: true, channel: "demo" }),
  ).toEqual({
    audioMode: "playback",
    audioSource: "voice.m4a",
    audioPlaying: true,
    audioLoop: true,
    audioChannel: "demo",
  });
  expect(
    resolveVoiceAudioSource({ mode: "playback", source: "voice.m4a", playing: true }, false),
  ).toMatchObject({
    audioMode: "playback",
    audioPlaying: false,
  });
  const states: string[] = [];
  const onStateChange = (state: string) => states.push(state);
  const resolved = resolveVoiceAudioSource({ mode: "playback", source: "clip.m4a", onStateChange });
  expect(resolved.onAudioState).toBe(onStateChange);
  resolved.onAudioState?.("interrupted");
  expect(states).toEqual(["interrupted"]);
  expect(resolveVoiceAudioSource({ mode: "manual" }).onAudioState).toBeUndefined();
});

test("the Android shaders are generated from the iOS source and are up to date", () => {
  const { swift, kotlin } = readSources();
  expect(kotlin).toBe(kotlinSource(swift));
  const { bodies, helpers } = agslFromMetal(swift);
  expect([...bodies.keys()].sort()).toEqual([...effects].sort());
  // Nothing Metal-only survives the conversion.
  const agsl = helpers + [...bodies.values()].join("\n");
  for (const metalOnly of ["constant U", "[[", "atan2(", "static ", "u.", "float4(color"]) {
    expect(agsl.includes(metalOnly)).toBe(false);
  }
  // Locals never shadow a uniform, which AGSL rejects.
  for (const uniform of ["res", "time", "scale", "strength", "extent", "radius", "line", "inset", "level", "stage", "count", "head", "tail", "dark", "rtl", "bands"]) {
    expect(agsl).not.toMatch(new RegExp(`\\b(float|float2|float4|int) ${uniform}\\b`));
  }
});

test("every effect the hosts accept has a shader on both platforms", () => {
  const swift = readFileSync(join(import.meta.dir, "../ios/effects/EffectShaders.swift"), "utf8");
  for (const effect of effects) {
    expect(swift).toContain(`fragment float4 effect_${effect}(`);
    expect(swift).toContain(`"${effect}"`);
  }
});

test("playback audio model holds, resumes, shares channels, releases frames only once played and keeps stale playback off the timeline", () => {
  const kit = join(dirname(fileURLToPath(import.meta.url)), "..");
  const run = (command: string, args: string[]) => {
    const result = spawnSync(command, args, { encoding: "utf8" });
    if (result.status !== 0) {
      throw new Error(`${command} ${args.join(" ")} failed\n${result.stdout}\n${result.stderr}`);
    }
    return result.stdout;
  };
  const dir = mkdtempSync(join(tmpdir(), "effect-audio-model-"));
  try {
    const binary = join(dir, "effect-audio-model");
    run("swiftc", [
      "-parse-as-library",
      join(kit, "ios/effects/EffectAudioModel.swift"),
      join(kit, "test/ios/EffectAudioModelMain.swift"),
      "-o",
      binary,
    ]);
    expect(run(binary, [])).toContain("effect audio model ok");
    const jar = join(dir, "effect-audio-model.jar");
    run("kotlinc", [
      join(kit, "android/src/main/java/com/margelo/nitro/uikit/effects/EffectAudioModel.kt"),
      join(kit, "test/android/EffectAudioModelTest.kt"),
      "-include-runtime",
      "-d",
      jar,
    ]);
    expect(run("java", ["-cp", jar, "com.margelo.nitro.uikit.EffectAudioModelTestKt"])).toContain(
      "effect audio model ok",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 120_000);
