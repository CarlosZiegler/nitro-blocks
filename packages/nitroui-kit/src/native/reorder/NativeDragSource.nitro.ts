import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/NativeDragSource";

/** Where a drag is in its life. `cancelled` also covers a drag the system or `cancelDrag` ended. */
export type DragPhase = "began" | "moved" | "ended" | "cancelled";

/**
 * Wraps the content a person drags: a reorder handle, a row or a grid tile. The native view owns
 * the touch, so the drag starts on the UI thread and the scroll view around it stops scrolling
 * once the drag begins. It reports the finger in window points, the space `getFrameInWindow` uses.
 */
@iOS({ language: "swift", implementation: { className: "HybridNativeDragSource" } })
@Android({ language: "kotlin", implementation: { className: "HybridNativeDragSource" } })
export declare class NativeDragSource extends View {
  public constructor();
  /**
   * Seconds the finger has to rest before the drag starts. Zero starts it on touch down, which is
   * what a handle does. A negative value turns dragging off.
   */
  pressDuration: number;
  /** Rocks the content slightly while true, the cue for an edit mode. Off when motion is reduced. */
  jiggle: boolean;
  onDrag: ((phase: DragPhase, x: number, y: number) => void) | undefined;
  /** Ends a drag in progress as `cancelled`. The finger has to lift before another drag starts. */
  cancelDrag(): void;
}
