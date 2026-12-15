import type { ColorValue } from "nitro-ui-renderer";
import type { ColorTokens, ChartTokens } from "../../theme";

/**
 * Where an effect takes its colors. `accent` follows the theme's accent, `neutral` its text
 * colors, `spectrum` four hues of the theme's data palette. `colors` on a family overrides it.
 */
export type EffectTone = "accent" | "neutral" | "spectrum";

/** Four colors for the shader, from an explicit list (repeating the last) or from the tone. */
export function effectColors(
  colors: Pick<ColorTokens, "accent" | "accentSoft" | "accentSoftForeground" | "foreground" | "muted">,
  chart: Pick<ChartTokens, "series">,
  tone: EffectTone,
  custom?: readonly ColorValue[],
): readonly ColorValue[] {
  if (custom && custom.length > 0) {
    const last = custom[Math.min(custom.length, 4) - 1]!;
    return [0, 1, 2, 3].map((index) => custom[index] ?? last);
  }
  if (tone === "neutral") return [colors.foreground, colors.muted, colors.foreground, colors.muted];
  if (tone === "spectrum") return [chart.series[0], chart.series[3], chart.series[4], chart.series[2]];
  return [colors.accent, colors.accentSoftForeground, colors.accent, colors.accentSoft];
}

/** Clamps to 0…1; anything that is not a finite number becomes 0. */
export function unit(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * Whether the effect's clock runs: never under reduced motion (system, theme or local), never
 * while the owner pauses it.
 */
export function effectAnimates(reducedMotion: boolean, paused = false): boolean {
  return !reducedMotion && !paused;
}

/** A positive multiplier, or 1. */
export function positive(value: number | undefined, fallback = 1): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Seconds a voice level takes to rise and to fall most of the way. */
export const VOICE_ATTACK = 0.06;
export const VOICE_RELEASE = 0.28;

/** Four normalized frequency bands (0 to 1): `[low, lowMid, highMid, high]`. */
export type VoiceAudioBands = readonly [number, number, number, number];

/**
 * What native playback is doing, as reported by `onStateChange`.
 * - `idle`: not started yet. `loading`: resolving, downloading or decoding the source.
 * - `playing`: audio is reaching the output; the effect follows it.
 * - `paused`: `playing` is false, or the effect is off screen or the app is in the background.
 * - `interrupted`: the system holds playback (a call, an alarm, another app taking audio focus,
 *   headphones unplugged). A transient interruption resumes by itself; after losing the output,
 *   playback waits until `playing` goes false and back to true.
 * - `ended`: a clip without `loop` finished. Set `playing` false and back to true to replay it.
 * - `failed`: the source could not be found, downloaded or decoded. The effect stays silent.
 */
export type VoiceAudioState = "idle" | "loading" | "playing" | "paused" | "interrupted" | "ended" | "failed";

/**
 * Audio source for voice effects (`VoiceGlow`, `VoiceRing`, `ThinkingOrb`).
 * - `manual`: follows `level` and optional `bands` passed by the app (e.g. a microphone meter).
 * - `playback`: plays and analyses a bundled resource, file path/URI, or HTTP(S) URL natively on
 *   iOS and Android, driving real-time level and four frequency bands (`low`, `lowMid`, `highMid`, `high`).
 */
export type VoiceAudioSource =
  | { readonly mode: "manual" }
  | {
      readonly mode: "playback";
      /** Bundled resource name (e.g. `"narration.m4a"`), file path/URI, or HTTP(S) URL. */
      readonly source: string;
      /** Plays while true (default true). */
      readonly playing?: boolean;
      /** Repeats from the start when the clip ends (default false). */
      readonly loop?: boolean;
      /**
       * Shared channel ID so multiple effects react to one playing stream without duplicating audio.
       * When an effect on the channel sets another `source`, the channel switches to it and every
       * effect on the channel follows the new source.
       */
      readonly channel?: string;
      /** Called when playback changes state, for example to update a play button after a call. */
      readonly onStateChange?: (state: VoiceAudioState) => void;
    };

export interface ResolvedVoiceAudioSource {
  readonly audioMode: "manual" | "playback";
  readonly audioSource: string;
  readonly audioPlaying: boolean;
  readonly audioLoop: boolean;
  readonly audioChannel: string;
  readonly onAudioState: ((state: string) => void) | undefined;
}

/**
 * The level envelope a voice effect eases with. Reduced motion keeps the envelope: the glow still
 * brightens with the voice, it only stops travelling.
 */
export function voiceEnvelope(attack: number | undefined, release: number | undefined) {
  const valid = (value: number | undefined, fallback: number) =>
    value !== undefined && Number.isFinite(value) && value >= 0 ? value : fallback;
  return { attack: valid(attack, VOICE_ATTACK), release: valid(release, VOICE_RELEASE) };
}

/** Clamps up to four frequency band energies to 0…1; omitted or empty returns an empty list. */
export function voiceBands(bands: readonly number[] | undefined): number[] {
  if (!bands || bands.length === 0) return [];
  const last = unit(bands[Math.min(bands.length, 4) - 1]);
  return [0, 1, 2, 3].map((index) => (index < bands.length ? unit(bands[index]) : last));
}

/** Normalizes a `VoiceAudioSource` into native host props. */
export function resolveVoiceAudioSource(
  source: VoiceAudioSource | undefined,
  active = true,
): ResolvedVoiceAudioSource {
  if (source?.mode === "playback") {
    const trimmed = source.source.trim();
    if (trimmed.length > 0) {
      return {
        audioMode: "playback",
        audioSource: trimmed,
        audioPlaying: active && (source.playing ?? true),
        audioLoop: source.loop ?? false,
        audioChannel: source.channel?.trim() ?? "",
        onAudioState: source.onStateChange as ((state: string) => void) | undefined,
      };
    }
  }
  return {
    audioMode: "manual",
    audioSource: "",
    audioPlaying: false,
    audioLoop: false,
    audioChannel: "",
    onAudioState: undefined,
  };
}
