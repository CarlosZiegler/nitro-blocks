import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativeDragSource, type DragPhase } from "./NativeDragSource.nitro";

export type { DragPhase, NativeDragSource };

export type DragSourceHostProps = SharedViewProps & {
  /** Seconds before the drag starts; zero for a handle, negative to turn dragging off. */
  pressDuration?: number;
  jiggle?: boolean;
  onDrag?: (phase: DragPhase, x: number, y: number) => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitDragSource: { view: NativeDragSource; props: DragSourceHostProps };
  }
}

/** The native touch owner of a draggable handle, row or tile. */
export const DragSourceHost = registerView("KitDragSource", () => new NativeDragSource(), {
  ...viewPropsSetters,
  pressDuration: (view, value) => {
    view.pressDuration = value ?? -1;
  },
  jiggle: (view, value) => {
    view.jiggle = value ?? false;
  },
  onDrag: (view, handler) => {
    view.onDrag = handler;
  },
});
