import type { ActionDetails } from "../../core";
import type { ResolvedThemeTokens } from "../../theme/tokens";

/** What a presentation draws behind its content. */
export type OverlayBackdrop = "dim" | "blur" | "none";

/** The blur material, from the lightest to the heaviest. iOS maps it to the system materials. */
export type OverlayBlurMaterial = "ultraThin" | "thin" | "regular" | "thick";

export type OverlayBlur = {
  /** Defaults to `thin`. */
  material?: OverlayBlurMaterial;
  /** From 0 (no blur) to 1 (the full material). Defaults to 1. */
  intensity?: number;
};

/** Options for a presentation that draws its own overlay (scrim). */
export type OverlayBackdropOptions = {
  /** Defaults to `dim`, the theme's `backdrop` color. */
  overlay?: OverlayBackdrop;
  /**
   * From 0 to 1. With `dim`, the opacity of the `backdrop` color (defaults to the token's own alpha).
   * With `blur`, a `backdrop` tint over the blur (defaults to 0).
   */
  overlayOpacity?: number;
  overlayBlur?: OverlayBlur;
  /** Whether a tap on the overlay dismisses the presentation. Defaults to `false`. */
  dismissOnOverlayPress?: boolean;
};

/**
 * Why a presentation opened or closed: `trigger` (its trigger button), `action` (a choice ran),
 * `cancel` (its cancel or close control), `overlay` (a tap on the overlay or outside the content),
 * `escape` (Escape, the VoiceOver or TalkBack escape gesture, Android back, or a system dismissal).
 * Controller and agent calls that pass no reason leave it out.
 */
export type OverlayChangeReason = "trigger" | "action" | "cancel" | "overlay" | "escape";

export interface OverlayChangeDetails extends ActionDetails {
  readonly reason?: OverlayChangeReason;
}

/** The motion a presentation's content and overlay share. Durations in seconds. */
export type PresentationMotion = {
  enterDuration: number;
  enterDampingRatio: number;
  exitDuration: number;
  exitDampingRatio: number;
  /** Scale the content enters from and exits to. 1 with reduced motion. */
  scale: number;
  /** Distance in points the content travels as it enters. 0 with reduced motion. */
  offset: number;
  /** A plain crossfade: no scale and no travel. */
  reduced: boolean;
};

export type ResolvedOverlayBackdrop = {
  overlay: OverlayBackdrop;
  /** The `backdrop` color with the alpha the overlay draws, as `#RRGGBBAA`. */
  color: string;
  /** The dim color a blur falls back to where the platform cannot blur, as `#RRGGBBAA`. */
  fallbackColor: string;
  material: OverlayBlurMaterial;
  intensity: number;
  dismissOnPress: boolean;
};

const HEX = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i;

function unit(value: number | undefined, fallback: number) {
  return value === undefined || !Number.isFinite(value) ? fallback : Math.min(1, Math.max(0, value));
}

function withAlpha(rgb: string, alpha: number) {
  return `#${rgb}${Math.round(alpha * 255)
    .toString(16)
    .padStart(2, "0")}`.toUpperCase();
}

/** Resolve overlay options against the theme. A blur with no tint draws the material alone. */
export function resolveOverlayBackdrop(
  options: OverlayBackdropOptions,
  tokens: Pick<ResolvedThemeTokens, "colors">,
): ResolvedOverlayBackdrop {
  const match = HEX.exec(tokens.colors.backdrop);
  const rgb = match?.[1] ?? "000000";
  const tokenAlpha = match?.[2] === undefined ? 0.4 : Number.parseInt(match[2], 16) / 255;
  const overlay = options.overlay ?? "dim";
  const alpha = overlay === "blur" ? unit(options.overlayOpacity, 0) : unit(options.overlayOpacity, tokenAlpha);
  return {
    overlay,
    color: withAlpha(rgb, overlay === "none" ? 0 : alpha),
    fallbackColor: withAlpha(rgb, Math.max(alpha, tokenAlpha)),
    material: options.overlayBlur?.material ?? "thin",
    intensity: unit(options.overlayBlur?.intensity, 1),
    dismissOnPress: options.dismissOnOverlayPress ?? false,
  };
}

/**
 * Enter on the theme's snappy spring, exit on a shorter critically damped one, so a close never
 * lingers. Reduced motion keeps the opacity and drops scale and travel.
 */
export function presentationMotion(
  tokens: Pick<ResolvedThemeTokens, "motion">,
  reducedMotion: boolean,
): PresentationMotion {
  const { spring, duration, enterOffset } = tokens.motion;
  if (reducedMotion) {
    const fade = Math.max(duration.stateChange, 0.1);
    return {
      enterDuration: fade,
      enterDampingRatio: 1,
      exitDuration: fade,
      exitDampingRatio: 1,
      scale: 1,
      offset: 0,
      reduced: true,
    };
  }
  return {
    enterDuration: spring.snappy.duration,
    enterDampingRatio: spring.snappy.dampingRatio,
    exitDuration: Math.max(duration.exit, spring.snappy.duration * 0.75),
    exitDampingRatio: 1,
    scale: 0.96,
    offset: enterOffset,
    reduced: false,
  };
}
