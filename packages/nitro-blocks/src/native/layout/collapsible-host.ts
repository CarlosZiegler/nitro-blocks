import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativeCollapsible } from "./NativeCollapsible.nitro";

export type CollapsibleHostProps = SharedViewProps & {
  expanded: boolean;
  /** Seconds; zero switches without motion. */
  duration?: number;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitCollapsible: { view: NativeCollapsible; props: CollapsibleHostProps };
  }
}

/**
 * A clipping region that animates its own height change and the layout that follows it.
 * Give it `layout.height = 0` while collapsed and no height while expanded.
 */
export const CollapsibleHost = registerView("KitCollapsible", () => new NativeCollapsible(), {
  ...viewPropsSetters,
  expanded: (view, value) => {
    view.expanded = value;
  },
  duration: (view, value) => {
    view.duration = value ?? 0;
  },
});
