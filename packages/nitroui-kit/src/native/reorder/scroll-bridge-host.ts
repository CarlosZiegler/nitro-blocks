import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativeScrollBridge } from "./NativeScrollBridge.nitro";

export type { NativeScrollBridge };

export type ScrollBridgeHostProps = SharedViewProps & {
  onScroll?: () => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitScrollBridge: { view: NativeScrollBridge; props: ScrollBridgeHostProps };
  }
}

/**
 * The native bridge to the scroll view of the `List` it wraps. Drive `autoScrollVelocity` on the
 * view through a ref; it changes every few frames during a drag and has no React prop.
 */
export const ScrollBridgeHost = registerView("KitScrollBridge", () => new NativeScrollBridge(), {
  ...viewPropsSetters,
  onScroll: (view, handler) => {
    view.onScroll = handler;
  },
});
