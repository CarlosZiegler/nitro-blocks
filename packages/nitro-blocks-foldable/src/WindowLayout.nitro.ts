import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/WindowLayout";

/** The coarse hinge state. Android infers `closed` from the hinge sensor when no fold spans the window. */
export type HingeStatus = "unknown" | "closed" | "partiallyOpen" | "fullyOpen";
/** `horizontal` runs left to right (tabletop when half open); `vertical` runs top to bottom (book). */
export type FoldOrientation = "horizontal" | "vertical";
export type FoldState = "flat" | "halfOpened";
/** `full` hides pixels behind a physical hinge; `none` is a seamless crease. */
export type OcclusionType = "none" | "full";
/** Where iPhone Duo puts the vertical bar. It follows the hardware, not the layout direction. */
export type VerticalBarEdge = "unspecified" | "leading" | "trailing";
/** The platform's own horizontal size class. Android reports `unspecified`. */
export type SystemSizeClass = "unspecified" | "compact" | "regular";
export type LayoutDirection = "ltr" | "rtl";
export type DisplayFeatureKind = "fold" | "hinge";

/** A rectangle in window coordinates: points on iOS, dp on Android. */
export interface LayoutRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutInsets {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/** A fold or hinge inside the window: `UIView.ReservedRegion` (division) on iOS, `FoldingFeature` on Android. */
export interface DisplayFeature {
  kind: DisplayFeatureKind;
  bounds: LayoutRect;
  /** Extra space the system asks to keep around the fold. Zero on Android. */
  margins: LayoutInsets;
  orientation: FoldOrientation;
  state: FoldState;
  occlusionType: OcclusionType;
  /** Content should not cross the feature: half open, or a physical hinge. */
  isSeparating: boolean;
}

/** The raw window state the native side reports. `useWindowLayout` derives posture and size classes from it. */
export interface NativeWindowState {
  width: number;
  height: number;
  scale: number;
  hingeStatus: HingeStatus;
  /** The device has a hinge (iOS 27.1 hinge interaction, Android hinge sensor or a reported fold). */
  hasHinge: boolean;
  systemWidthClass: SystemSizeClass;
  verticalBarEdge: VerticalBarEdge;
  displayFeatures: DisplayFeature[];
  /** Cameras, the Dynamic Island and display cutouts, in window coordinates. */
  occlusions: LayoutRect[];
  /** Logical direction of the native window. */
  layoutDirection?: LayoutDirection;
}

export interface HingeAngleReading {
  /** Degrees from 0 (closed) to 180 (flat). */
  angle: number;
  status: HingeStatus;
}

@iOS({ language: "swift", implementation: { className: "HybridWindowLayout" } })
@Android({ language: "kotlin", implementation: { className: "HybridWindowLayout" } })
export declare class WindowLayout extends HybridObject {
  public constructor();

  /** The current state of the app's active window. Synchronous, so the first render has it. */
  getState(): NativeWindowState;
  /** Calls `onChange` after the window size, a fold, the hinge status, the vertical bar or an occlusion changes. */
  observeState(onChange: (state: NativeWindowState) => void): () => void;
  /** The last hinge angle, or undefined before the first reading or on devices without a hinge. */
  getHingeAngle(): HingeAngleReading | undefined;
  /**
   * Streams the hinge angle for motion and haptics, never for layout. The Android sensor and the
   * iOS angle forwarding run only while at least one observer is registered.
   */
  observeHingeAngle(onChange: (reading: HingeAngleReading) => void): () => void;
}
