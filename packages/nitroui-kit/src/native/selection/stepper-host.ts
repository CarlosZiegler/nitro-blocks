import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeStepper } from "./NativeStepper.nitro";

type HostProps = Omit<SharedViewProps, "children"> & {
  label: string;
  hint?: string;
  disabled: boolean;
  minimumValue: number;
  maximumValue: number;
  stepValue: number;
  wraps: boolean;
  tintColor?: ColorValue;
  onChange: (increment: boolean) => void;
  onAdjust: (increment: boolean) => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitStepper: { view: NativeStepper; props: HostProps };
  }
}

export const StepperHost = registerView("KitStepper", () => new NativeStepper(), {
  ...viewPropsSetters,
  label: (view, value) => {
    view.label = value;
  },
  hint: (view, value) => {
    view.hint = value;
  },
  disabled: (view, value) => {
    view.disabled = value;
  },
  minimumValue: (view, value) => {
    view.minimumValue = value;
  },
  maximumValue: (view, value) => {
    view.maximumValue = value;
  },
  stepValue: (view, value) => {
    view.stepValue = value;
  },
  wraps: (view, value) => {
    view.wraps = value;
  },
  tintColor: (view, value) => {
    view.tintColor = value === undefined ? undefined : processColor(value);
  },
  onChange: (view, value) => {
    view.onChange = value;
  },
  onAdjust: (view, value) => {
    view.onAdjust = value;
  },
});
