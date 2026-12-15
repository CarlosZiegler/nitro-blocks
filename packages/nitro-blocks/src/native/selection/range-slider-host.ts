import {
  processColor,
  registerView,
  viewPropsSetters,
  type ColorValue,
  type SharedViewProps,
} from "nitro-ui-renderer";
import { NativeRangeSlider, type RangeThumb } from "./NativeRangeSlider.nitro";

export type RangeSliderHostProps = Omit<SharedViewProps, "children"> & {
  label: string;
  minLabel: string;
  maxLabel: string;
  disabled: boolean;
  liveDrag: boolean;
  reducedMotion: boolean;
  stepFraction: number;
  minDistanceFraction: number;
  activeColor: ColorValue;
  inactiveColor: ColorValue;
  thumbColor: ColorValue;
  thumbBorderColor: ColorValue;
  histogramActiveColor: ColorValue;
  histogramInactiveColor: ColorValue;
  histogram: number[];
  histogramHeight: number;
  onStart?: (thumb: RangeThumb) => void;
  onChange?: (low: number, high: number, thumb: RangeThumb, fromTouch: boolean) => void;
  onEnd?: (completed: boolean) => void;
  onAdjust?: (thumb: RangeThumb, increment: boolean) => void;
};

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    KitRangeSlider: { view: NativeRangeSlider; props: RangeSliderHostProps };
  }
}

export const RangeSliderHost = registerView(
  "KitRangeSlider",
  () => new NativeRangeSlider(),
  {
    ...viewPropsSetters,
    label: (view, value) => {
      view.label = value;
    },
    minLabel: (view, value) => {
      view.minLabel = value;
    },
    maxLabel: (view, value) => {
      view.maxLabel = value;
    },
    disabled: (view, value) => {
      view.disabled = value;
    },
    liveDrag: (view, value) => {
      view.liveDrag = value;
    },
    reducedMotion: (view, value) => {
      view.reducedMotion = value;
    },
    stepFraction: (view, value) => {
      view.stepFraction = value;
    },
    minDistanceFraction: (view, value) => {
      view.minDistanceFraction = value;
    },
    activeColor: (view, value) => {
      view.activeColor = processColor(value);
    },
    inactiveColor: (view, value) => {
      view.inactiveColor = processColor(value);
    },
    thumbColor: (view, value) => {
      view.thumbColor = processColor(value);
    },
    thumbBorderColor: (view, value) => {
      view.thumbBorderColor = processColor(value);
    },
    histogramActiveColor: (view, value) => {
      view.histogramActiveColor = processColor(value);
    },
    histogramInactiveColor: (view, value) => {
      view.histogramInactiveColor = processColor(value);
    },
    histogram: (view, value) => {
      view.histogram = value;
    },
    histogramHeight: (view, value) => {
      view.histogramHeight = value;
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
  },
);
