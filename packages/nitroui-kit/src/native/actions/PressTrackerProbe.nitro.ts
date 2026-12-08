import { Android, iOS, type HybridObject } from "nitro-core";
import type { NativePressable } from "./NativePressable.nitro";

export * from "#nitro/PressTrackerProbe";

/** Drives the tracker on a mounted pressable in an iOS debug build. */
@iOS({ language: "swift", implementation: { className: "HybridPressTrackerProbe" } })
@Android({ language: "kotlin", implementation: { className: "HybridPressTrackerProbe" } })
export declare class PressTrackerProbe extends HybridObject {
  public constructor();
  /** Steps the tracker with a point in the mounted view's local coordinates. */
  step(target: NativePressable, phase: string, x: number, y: number): boolean;
  /**
   * Taps the mounted semantics element with this accessibility label on its first text, the way a
   * finger lands on a row's title: window hit-testing, touch ownership, then the press tracker.
   * Returns `pressed`, or why the tap did not press (`missing`, `covered`, `not-owned`, ...).
   */
  tapSemantics(label: string): string;
  /**
   * Reports `element:<opacity> tint:<opacity>` for the element with this accessibility label.
   * Use tap to press, read and release, or use press, read and release across separate updates.
   * Returns `missing` without a matching element.
   */
  pressLookSemantics(label: string, phase: string): string;
}
