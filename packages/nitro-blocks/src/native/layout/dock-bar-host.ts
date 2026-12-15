import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativeDockBar } from "./NativeDockBar.nitro";

export type DockHostProps = SharedViewProps & {
  /** Fired only when content starts or stops extending under the bar. */
  onOccludedChange?: (occluded: boolean) => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitDockBar: { view: NativeDockBar; props: DockHostProps };
  }
}

/**
 * The dock itself. Place it as a sibling of the scroll view, after it in the parent, so the host
 * can see that sibling. A scroll view wrapped inside this host is not observed.
 */
export const DockHost = registerView("KitDockBar", () => new NativeDockBar(), {
  ...viewPropsSetters,
  onOccludedChange: (view, handler) => {
    view.onOccludedChange = handler;
  },
});
