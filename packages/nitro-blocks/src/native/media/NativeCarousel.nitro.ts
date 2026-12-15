import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeCarousel";

/** How a native carousel move started. Mirrors `CarouselChangeReason` without the JS-only ones. */
export type CarouselMoveReason = "swipe" | "autoplay" | "accessibility";
export type CarouselEffectKind = "none" | "scale" | "parallax";
export type CarouselSnapKind = "page" | "free";
export type CarouselAccessibilityKind = "adjustable" | "items";
/** `auto` follows the platform layout direction of the view. */
export type StripDirection = "auto" | "ltr" | "rtl";

/**
 * A horizontal strip that owns its scroll physics: snapping to item resting offsets, autoplay,
 * per-frame effects and the live position page indicators follow. React lays the mounted items
 * out at their content positions; JavaScript hears only discrete events (index, range, size).
 *
 * The resting offset of repeated-strip index `v` is
 * `floor(v / snapOffsets.length) * cycleLength + snapOffsets[v % snapOffsets.length]`.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeCarousel" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeCarousel" } })
export declare class NativeCarousel extends View {
  public constructor();
  /** Resting scroll offsets (points) of one cycle's items, in item order. */
  snapOffsets: number[];
  /** One cycle's width when the strip loops; zero otherwise. */
  cycleLength: number;
  /** Items times cycles. */
  virtualCount: number;
  /** Scrollable content width in points. */
  contentLength: number;
  /** The repeated-strip index to show before the first move, and after a data change. */
  restingIndex: number;
  /** Right to left mirrors the strip; the items' content is mirrored back. */
  direction: StripDirection;
  effect: CarouselEffectKind;
  /** 0…1, how strong `effect` is. */
  effectIntensity: number;
  snap: CarouselSnapKind;
  /** Seconds between automatic advances. Zero turns autoplay off. */
  autoplayInterval: number;
  /** Jump instead of animating programmatic moves; effects are off. */
  reducedMotion: boolean;
  /** Spring for programmatic moves, from `motion.spring`. */
  springDuration: number;
  springDamping: number;
  scrollEnabled: boolean;
  accessibilityMode: CarouselAccessibilityKind;
  accessibilityText: string;
  /** Spoken value per item (adjustable mode), e.g. "Lisbon, 2 of 5". */
  accessibilityValues: string[];
  accessibilityHintText: string | undefined;
  /** Page indicators with the same id follow this strip's position every frame. */
  linkId: string;
  /** The strip settled on, or is decelerating towards, another repeated-strip index. */
  onIndexChange: ((index: number, reason: CarouselMoveReason) => void) | undefined;
  /** Items whose resting offset is within one viewport of the current offset changed. */
  onVisibleRangeChange: ((first: number, last: number) => void) | undefined;
  /** The viewport size changed (points). */
  onViewportChange: ((width: number, height: number) => void) | undefined;
  /** The strip came to rest. */
  onSettle: ((index: number) => void) | undefined;
  /** Double tap on the adjustable element, or TalkBack's click action. */
  onActivate: (() => void) | undefined;
  /** Moves to a repeated-strip index with the spring, or at once when `animated` is false. */
  scrollToIndex(index: number, animated: boolean): void;
}
