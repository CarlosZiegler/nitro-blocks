import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeShimmerView } from "./NativeShimmerView.nitro";

export type NativeShimmerProps = Omit<SharedViewProps, "children"> & {
  animating: boolean;
  highlightColor?: ColorValue;
  cycleDuration?: number;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitShimmerView: { view: NativeShimmerView; props: NativeShimmerProps };
  }
}

/** One native highlight sweep. Reduced motion leaves `animating` false, so the view stays still. */
export const ShimmerHost = registerView("KitShimmerView", () => new NativeShimmerView(), {
  ...viewPropsSetters,
  animating: (view, value) => {
    view.animating = value;
  },
  highlightColor: (view, value) => {
    view.highlightColor = value === undefined ? undefined : processColor(value);
  },
  cycleDuration: (view, value) => {
    view.cycleDuration = value ?? 1.15;
  },
});
