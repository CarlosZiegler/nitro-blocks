import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativeSkeletonPulse } from "./NativeSkeletonPulse.nitro";

export type NativeSkeletonPulseProps = SharedViewProps & {
  animating: boolean;
  cycleDuration?: number;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitSkeletonPulse: { view: NativeSkeletonPulse; props: NativeSkeletonPulseProps };
  }
}

/** One opacity breath. `animating` false stops the breath and restores full opacity. */
export const PulseHost = registerView("KitSkeletonPulse", () => new NativeSkeletonPulse(), {
  ...viewPropsSetters,
  animating: (view, value) => {
    view.animating = value;
  },
  cycleDuration: (view, value) => {
    view.cycleDuration = value ?? 1.15;
  },
});
