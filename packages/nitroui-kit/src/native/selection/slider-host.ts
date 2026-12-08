import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeSlider } from "./NativeSlider.nitro";

type HostProps = Omit<SharedViewProps, "children"> & {
  label: string;
  disabled: boolean;
  activeColor: ColorValue;
  inactiveColor: ColorValue;
  thumbColor?: ColorValue;
  onStart: () => void;
  onChange: (position: number, fromTouch: boolean) => void;
  onEnd: (completed: boolean) => void;
  onAdjust: (increment: boolean) => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitSlider: { view: NativeSlider; props: HostProps };
  }
}

export const SliderHost = registerView("KitSlider", () => new NativeSlider(), {
  ...viewPropsSetters,
  label: (view, value) => {
    view.label = value;
  },
  disabled: (view, value) => {
    view.disabled = value;
  },
  activeColor: (view, value) => {
    view.activeColor = processColor(value);
  },
  inactiveColor: (view, value) => {
    view.inactiveColor = processColor(value);
  },
  thumbColor: (view, value) => {
    view.thumbColor = value === undefined ? undefined : processColor(value);
  },
  onStart: (view, value) => {
    view.onStart = value;
  },
  onChange: (view, value) => {
    view.onChange = value;
  },
  onEnd: (view, value) => {
    view.onEnd = value;
  },
  onAdjust: (view, value) => {
    view.onAdjust = value;
  },
});
