import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativePulseMark } from "./NativePulseMark.nitro";

export type PulseHostProps = Omit<SharedViewProps, "children"> & {
  animating: boolean;
  /** Seconds of one out-and-back. */
  cycleDuration?: number;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitPulseMark: { view: NativePulseMark; props: PulseHostProps };
  }
}

/** Repeating native scale. Pass `animating` false for reduced motion so the layer stays still. */
export const PulseHost = registerView("KitPulseMark", () => new NativePulseMark(), {
  ...viewPropsSetters,
  animating: (view, value) => {
    view.animating = value;
  },
  cycleDuration: (view, value) => {
    view.cycleDuration = value ?? 1.15;
  },
});
