import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeEffectView";

/**
 * One native shader surface for every effect family. Metal draws it on iOS and an AGSL
 * `RuntimeShader` on Android 13+, with a Canvas fallback below. The clock, the level smoothing,
 * the stage blend and the indicator spring all run natively, so JavaScript only sets props.
 *
 * The host stops drawing while it has no window, its app is in the background, it is hidden or
 * scrolled off screen, or it has nothing to animate. Low Power Mode, Battery Saver and a warm
 * device halve the frame rate; a critical thermal state keeps the last frame still.
 *
 * It can host children: `liquidMetal` and `voiceGlow` draw below them, every other effect above.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeEffectView" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeEffectView" } })
export declare class NativeEffectView extends View {
  public constructor();
  /** `borderBeam`, `orb`, `voiceGlow`, `voiceRing`, `liquidMetal`, `generation` or `gooey`. */
  effect: string;
  /** Up to four RGBA colors (see `processColor`); missing ones repeat the last. */
  colors: number[];
  /** False keeps the clock still: reduced motion, `paused`, or an inactive beam. */
  animated: boolean;
  /** Effect-specific target stage, blended natively over `transition` seconds. */
  stage: number;
  /** Seconds a stage change takes. Zero snaps. */
  transition: number;
  /** Clock multiplier. One is the designed speed. */
  speed: number;
  /** Opacity of the effect, 0 to 1. */
  strength: number;
  /** Effect-specific size: beam length as a fraction of the perimeter, ring or glow reach. */
  extent: number;
  /** Corner radius of the shape the effect follows, in points. */
  shapeRadius: number;
  /** Line width in points (beam core, ring stroke, metal border). */
  lineWidth: number;
  /** Points the effect may draw outside the shape it follows (glow bleed). */
  inset: number;
  /** Target audio level, 0 to 1. The host eases toward it with `attack` and `release`. */
  level: number;
  /** Optional four frequency bands `[low, lowMid, highMid, high]` (0 to 1). Empty derives from `level`. */
  bands: number[];
  /** Audio analysis mode: `"manual"` (props) or `"playback"` (native audio player + FFT). */
  audioMode: string;
  /** Bundled resource name, file path/URI, or HTTP(S) URL for `"playback"` mode. */
  audioSource: string;
  /** Starts or pauses native playback in `"playback"` mode. */
  audioPlaying: boolean;
  /** Loops native playback in `"playback"` mode. */
  audioLoop: boolean;
  /** Optional shared channel ID so multiple effects follow one native playback stream. */
  audioChannel: string;
  /**
   * Called on the JS thread when playback changes state: `idle`, `loading`, `playing`, `paused`,
   * `interrupted`, `ended` or `failed`.
   */
  onAudioState: ((state: string) => void) | undefined;
  /** Seconds the level takes to rise most of the way. */
  attack: number;
  /** Seconds the level takes to fall most of the way. */
  release: number;
  /** Number of segments or blobs (Gooey). */
  count: number;
  /** Selected segment (Gooey). The host springs to it. */
  index: number;
  /** Dark appearance tuning. */
  dark: boolean;
}
