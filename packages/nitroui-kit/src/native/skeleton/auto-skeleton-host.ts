import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeAutoSkeleton } from "./NativeAutoSkeleton.nitro";

export type NativeAutoSkeletonProps = SharedViewProps & {
  loading: boolean;
  animating: boolean;
  shimmer: boolean;
  cycleDuration?: number;
  boneColor: ColorValue;
  highlightColor?: ColorValue;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitAutoSkeleton: { view: NativeAutoSkeleton; props: NativeAutoSkeletonProps };
  }
}

/** Measures the children and draws bones over them while `loading` is true. */
export const AutoSkeletonHost = registerView("KitAutoSkeleton", () => new NativeAutoSkeleton(), {
  ...viewPropsSetters,
  loading: (view, value) => {
    view.loading = value;
  },
  animating: (view, value) => {
    view.animating = value;
  },
  shimmer: (view, value) => {
    view.shimmer = value;
  },
  cycleDuration: (view, value) => {
    view.cycleDuration = value ?? 1.15;
  },
  boneColor: (view, value) => {
    view.boneColor = processColor(value);
  },
  highlightColor: (view, value) => {
    view.highlightColor = value === undefined ? undefined : processColor(value);
  },
});
