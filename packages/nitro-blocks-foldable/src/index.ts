import { createNativeWindowLayout } from "./native";
import { registerNativeSource } from "./store";

registerNativeSource(createNativeWindowLayout);

export { useHingeAngle, usePosture, useWindowLayout, useWindowSizeClass, type WindowSizeClass } from "./hooks";
export {
  deriveWindowLayout,
  heightBreakpoints,
  heightSizeClassFor,
  panesFor,
  postureFor,
  widthBreakpoints,
  widthSizeClassFor,
  type FoldPosture,
  type HeightSizeClass,
  type WidthSizeClass,
  type WindowLayout,
  type WindowOrientation,
  type WindowSize,
} from "./layout";
export { getHingeAngle, getWindowLayout, subscribeHingeAngle, subscribeWindowLayout } from "./store";
export type {
  DisplayFeature,
  DisplayFeatureKind,
  FoldOrientation,
  FoldState,
  HingeAngleReading,
  HingeStatus,
  LayoutInsets,
  LayoutRect,
  NativeWindowState,
  OcclusionType,
  SystemSizeClass,
  VerticalBarEdge,
  LayoutDirection,
} from "./WindowLayout.nitro";
