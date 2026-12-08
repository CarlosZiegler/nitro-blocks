import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { NativePressScale } from "./NativePressScale.nitro";

export type PressScaleHostProps = SharedViewProps & {
  pressedScale?: number;
  animated?: boolean;
  pressInDuration?: number;
  releaseDuration?: number;
  releaseDampingRatio?: number;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitPressScale: { view: NativePressScale; props: PressScaleHostProps };
  }
}

/**
 * Wrap one pressable `Semantics` control. The native view follows that control's touch tracking
 * and springs the whole content to `pressedScale`, with no JavaScript during the press.
 */
export const PressScaleHost = registerView("KitPressScale", () => new NativePressScale(), {
  ...viewPropsSetters,
  pressedScale: (view, value) => {
    view.pressedScale = value ?? 1;
  },
  animated: (view, value) => {
    view.animated = value ?? true;
  },
  pressInDuration: (view, value) => {
    view.pressInDuration = value ?? 0.08;
  },
  releaseDuration: (view, value) => {
    view.releaseDuration = value ?? 0.3;
  },
  releaseDampingRatio: (view, value) => {
    view.releaseDampingRatio = value ?? 0.86;
  },
});
