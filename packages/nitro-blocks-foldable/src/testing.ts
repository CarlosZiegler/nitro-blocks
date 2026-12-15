import { deriveWindowLayout, type WindowLayout } from "./layout";
import { setWindowLayoutSource, type WindowLayoutSource } from "./store";
import type { DisplayFeature, HingeAngleReading, HingeStatus, LayoutRect, NativeWindowState } from "./WindowLayout.nitro";

export { setWindowLayoutSource, type WindowLayoutSource } from "./store";

const noMargins = { top: 0, left: 0, bottom: 0, right: 0 };

function fold(
  bounds: LayoutRect,
  orientation: DisplayFeature["orientation"],
  halfOpened: boolean,
  occlusionType: DisplayFeature["occlusionType"] = "none",
): DisplayFeature {
  return {
    kind: occlusionType === "full" ? "hinge" : "fold",
    bounds,
    margins: noMargins,
    orientation,
    state: halfOpened ? "halfOpened" : "flat",
    occlusionType,
    isSeparating: halfOpened || occlusionType === "full",
  };
}

function window(
  width: number,
  height: number,
  hingeStatus: HingeStatus,
  extra: Partial<NativeWindowState> = {},
): NativeWindowState {
  return {
    width,
    height,
    scale: 3,
    hingeStatus,
    hasHinge: hingeStatus !== "unknown",
    systemWidthClass: "unspecified",
    verticalBarEdge: "unspecified",
    displayFeatures: [],
    occlusions: [],
    ...extra,
  };
}

const duo = { long: 951, short: 669, fold: 455.5, band: 40 };
const foldInner = { width: 673, height: 841 };
const flip = { width: 412, height: 915 };

/**
 * Window states for every posture. The iPhone Duo values were read on the iOS 27.1 simulator: the
 * fold is a 40 pt band, book posture is the inner display held wide, tabletop the inner display held
 * tall. The Android values follow the emulator profiles. Use them to test layouts without a device.
 */
export const windowLayoutPresets = {
  /** A phone without a hinge (iPhone 17 Pro). */
  phone: window(402, 874, "unknown", { systemWidthClass: "compact" }),
  /** iPhone Duo closed: the outer display, with the vertical bar on the trailing edge. */
  duoClosed: window(466, 678, "closed", { systemWidthClass: "compact", verticalBarEdge: "trailing" }),
  /** iPhone Duo open flat and held wide: the fold is there but does not separate. */
  duoFlat: window(duo.long, duo.short, "fullyOpen", {
    systemWidthClass: "regular",
    verticalBarEdge: "trailing",
    displayFeatures: [fold({ x: duo.fold, y: 0, width: duo.band, height: duo.short }, "vertical", false)],
  }),
  /** iPhone Duo half open and held wide: two pages side by side. */
  duoBook: window(duo.long, duo.short, "partiallyOpen", {
    systemWidthClass: "regular",
    verticalBarEdge: "trailing",
    displayFeatures: [fold({ x: duo.fold, y: 0, width: duo.band, height: duo.short }, "vertical", true)],
  }),
  /** iPhone Duo half open and held tall, resting on the table. */
  duoTabletop: window(duo.short, duo.long, "partiallyOpen", {
    systemWidthClass: "regular",
    displayFeatures: [fold({ x: 0, y: duo.fold, width: duo.short, height: duo.band }, "horizontal", true)],
  }),
  /** Galaxy Z Fold class closed: the narrow cover display. */
  foldClosed: window(337, 841, "closed"),
  foldFlat: window(foldInner.width, foldInner.height, "fullyOpen", {
    displayFeatures: [fold({ x: 336.5, y: 0, width: 0, height: foldInner.height }, "vertical", false)],
  }),
  foldBook: window(foldInner.width, foldInner.height, "partiallyOpen", {
    displayFeatures: [fold({ x: 336.5, y: 0, width: 0, height: foldInner.height }, "vertical", true)],
  }),
  /** Galaxy Z Fold class in Flex Mode, rotated to landscape. */
  foldTabletop: window(foldInner.height, foldInner.width, "partiallyOpen", {
    displayFeatures: [fold({ x: 0, y: 336.5, width: foldInner.height, height: 0 }, "horizontal", true)],
  }),
  /** Galaxy Z Flip class open flat. */
  flipFlat: window(flip.width, flip.height, "fullyOpen", {
    displayFeatures: [fold({ x: 0, y: 457.5, width: flip.width, height: 0 }, "horizontal", false)],
  }),
  /** Galaxy Z Flip class in Flex Mode: content above the fold, controls below. */
  flipTabletop: window(flip.width, flip.height, "partiallyOpen", {
    displayFeatures: [fold({ x: 0, y: 457.5, width: flip.width, height: 0 }, "horizontal", true)],
  }),
  /** Two panels joined by a physical hinge: separating even when flat. */
  dualScreen: window(1114, 705, "fullyOpen", {
    displayFeatures: [fold({ x: 540, y: 0, width: 34, height: 705 }, "vertical", false, "full")],
  }),
} satisfies Record<string, NativeWindowState>;

export type WindowLayoutPreset = keyof typeof windowLayoutPresets;

export function mockWindowState(
  base: WindowLayoutPreset | NativeWindowState,
  overrides: Partial<NativeWindowState> = {},
): NativeWindowState {
  const state = typeof base === "string" ? windowLayoutPresets[base] : base;
  return { ...state, ...overrides };
}

/** The layout `useWindowLayout` would return for a preset, for assertions and fixtures. */
export function mockWindowLayout(
  base: WindowLayoutPreset | NativeWindowState,
  overrides?: Partial<NativeWindowState>,
): WindowLayout {
  return deriveWindowLayout(mockWindowState(base, overrides));
}

export interface MockWindowLayoutSource extends WindowLayoutSource {
  setState(next: NativeWindowState): void;
  emitHingeAngle(reading: HingeAngleReading): void;
  /** Observers registered now: 0 means the native stream would be stopped. */
  readonly stateObservers: number;
  readonly hingeObservers: number;
}

export function createMockWindowLayoutSource(initial: NativeWindowState): MockWindowLayoutSource {
  let state = initial;
  let angle: HingeAngleReading | undefined;
  const stateListeners = new Set<(state: NativeWindowState) => void>();
  const hingeListeners = new Set<(reading: HingeAngleReading) => void>();
  return {
    getState: () => state,
    observeState(onChange) {
      stateListeners.add(onChange);
      return () => stateListeners.delete(onChange);
    },
    getHingeAngle: () => angle,
    observeHingeAngle(onChange) {
      hingeListeners.add(onChange);
      return () => hingeListeners.delete(onChange);
    },
    setState(next) {
      state = next;
      for (const listener of [...stateListeners]) listener(next);
    },
    emitHingeAngle(reading) {
      angle = reading;
      for (const listener of [...hingeListeners]) listener(reading);
    },
    get stateObservers() {
      return stateListeners.size;
    },
    get hingeObservers() {
      return hingeListeners.size;
    },
  };
}

let installed: MockWindowLayoutSource | undefined;

/**
 * Replaces the native module with a preset or a state, and updates mounted hooks.
 * The first call installs the mock; later calls change its state.
 */
export function setMockWindowLayout(
  base: WindowLayoutPreset | NativeWindowState,
  overrides?: Partial<NativeWindowState>,
): MockWindowLayoutSource {
  const next = mockWindowState(base, overrides);
  if (installed) {
    installed.setState(next);
    return installed;
  }
  installed = createMockWindowLayoutSource(next);
  setWindowLayoutSource(installed);
  return installed;
}

/** Sends a hinge angle to `useHingeAngle` subscribers of the installed mock. */
export function emitMockHingeAngle(angle: number, status: HingeStatus = "partiallyOpen") {
  installed?.emitHingeAngle({ angle, status });
}

/** Removes the mock and goes back to the native module. */
export function resetMockWindowLayout() {
  installed = undefined;
  setWindowLayoutSource(undefined);
}
