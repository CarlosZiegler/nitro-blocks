import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeProgressView } from "./NativeProgressView.nitro";

export type NativeProgressProps = Omit<SharedViewProps, "children"> & {
  mode: "bar" | "spinner";
  progress: number;
  size: "sm" | "md" | "lg";
  animating: boolean;
  label: string;
  valueText?: string;
  busyLabel?: string;
  trackColor?: ColorValue;
  indicatorColor?: ColorValue;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitProgressView: { view: NativeProgressView; props: NativeProgressProps };
  }
}

export const ProgressHost = registerView("KitProgressView", () => new NativeProgressView(), {
  ...viewPropsSetters,
  mode: (view, value) => {
    view.mode = value;
  },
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
  busyLabel: (view, value) => {
    view.busyLabel = value;
  },
  trackColor: (view, value) => {
    view.trackColor = value === undefined ? undefined : processColor(value);
  },
  indicatorColor: (view, value) => {
    view.indicatorColor = value === undefined ? undefined : processColor(value);
  },
});
