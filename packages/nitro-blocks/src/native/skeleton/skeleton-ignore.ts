import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativeSkeletonIgnore } from "./NativeSkeletonIgnore.nitro";

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitSkeletonIgnore: { view: NativeSkeletonIgnore; props: SharedViewProps };
  }
}

/** A marker the auto-skeleton walk skips, together with everything inside it. */
export const SkeletonIgnoreHost = registerView("KitSkeletonIgnore", () => new NativeSkeletonIgnore(), {
  ...viewPropsSetters,
});
