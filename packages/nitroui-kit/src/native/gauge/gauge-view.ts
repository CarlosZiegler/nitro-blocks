import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeGaugeView } from "./NativeGaugeView.nitro";

export type NativeGaugeProps = Omit<SharedViewProps, "children"> & {
  progress: number;
  size: "sm" | "md" | "lg";
  animating: boolean;
  label: string;
  valueText: string;
  trackColor?: ColorValue;
  indicatorColor?: ColorValue;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitGaugeView: { view: NativeGaugeView; props: NativeGaugeProps };
  }
}

export const GaugeHost = registerView("KitGaugeView", () => new NativeGaugeView(), {
  ...viewPropsSetters,
  progress: (view, value) => {
    view.progress = value;
  },
  size: (view, value) => {
    view.size = value;
  },
  animating: (view, value) => {
    view.animating = value;
  },
  label: (view, value) => {
    view.label = value;
  },
  valueText: (view, value) => {
    view.valueText = value;
  },
  trackColor: (view, value) => {
    view.trackColor = value === undefined ? undefined : processColor(value);
  },
  indicatorColor: (view, value) => {
    view.indicatorColor = value === undefined ? undefined : processColor(value);
  },
});
