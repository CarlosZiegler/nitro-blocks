import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativePulseMark";

/**
 * A decorative halo that scales out and back on the layer. Reduced motion leaves `animating`
 * false, which removes the animation and resets the scale. The host has no children: the icon
 * sits beside it, so the pulse never scales the glyph.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativePulseMark" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativePulseMark" } })
export declare class NativePulseMark extends View {
  public constructor();
  animating: boolean;
  /** Seconds of one out-and-back, from `motion.duration.shimmerCycle`. */
  cycleDuration: number;
}
