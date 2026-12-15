import { deriveWindowLayout, flatWindowState, sameWindowState, type WindowLayout } from "./layout";
import type { HingeAngleReading, NativeWindowState } from "./WindowLayout.nitro";

/** What the hooks read: the native module, or a mock from `nitro-blocks-foldable/testing`. */
export interface WindowLayoutSource {
  getState(): NativeWindowState;
  observeState(onChange: (state: NativeWindowState) => void): () => void;
  getHingeAngle(): HingeAngleReading | undefined;
  observeHingeAngle(onChange: (reading: HingeAngleReading) => void): () => void;
}

const staticSource: WindowLayoutSource = {
  getState: () => flatWindowState,
  observeState: () => () => {},
  getHingeAngle: () => undefined,
  observeHingeAngle: () => () => {},
};

let createNativeSource: () => WindowLayoutSource = () => staticSource;
let nativeSource: WindowLayoutSource | undefined;
let overrideSource: WindowLayoutSource | undefined;

/** Installed by the package entry, so the pure store loads without the native runtime. */
export function registerNativeSource(create: () => WindowLayoutSource) {
  createNativeSource = create;
}

function source(): WindowLayoutSource {
  if (overrideSource) return overrideSource;
  if (!nativeSource) {
    try {
      nativeSource = createNativeSource();
    } catch {
      // A host without the native module (a test runner, a web preview) gets a flat window.
      nativeSource = staticSource;
    }
  }
  return nativeSource;
}

let state: NativeWindowState | undefined;
let layout: WindowLayout | undefined;
const layoutListeners = new Set<() => void>();
let stopLayout: (() => void) | undefined;

function accept(next: NativeWindowState) {
  if (state && layout && sameWindowState(state, next)) return false;
  state = next;
  layout = deriveWindowLayout(next);
  return true;
}

function readState() {
  try {
    return source().getState();
  } catch {
    return flatWindowState;
  }
}

/** The current layout. Identity stays the same until the window really changes. */
export function getWindowLayout(): WindowLayout {
  // Without a native subscription the cache can be stale, so read synchronously.
  if (!stopLayout || !layout) accept(readState());
  return layout as WindowLayout;
}

/** Subscribes to layout changes. One native observer serves every listener. */
export function subscribeWindowLayout(listener: () => void): () => void {
  layoutListeners.add(listener);
  if (!stopLayout) {
    accept(readState());
    try {
      stopLayout = source().observeState((next) => {
        if (!accept(next)) return;
        for (const notify of [...layoutListeners]) notify();
      });
    } catch {
      stopLayout = () => {};
    }
  }
  return () => {
    layoutListeners.delete(listener);
    if (layoutListeners.size === 0 && stopLayout) {
      const stop = stopLayout;
      stopLayout = undefined;
      stop();
    }
  };
}

let hingeAngle: HingeAngleReading | null = null;
const hingeListeners = new Set<() => void>();
let stopHinge: (() => void) | undefined;

function acceptAngle(next: HingeAngleReading | null) {
  if (hingeAngle === next || (hingeAngle && next && Object.is(hingeAngle.angle, next.angle) && hingeAngle.status === next.status)) {
    return false;
  }
  hingeAngle = next;
  return true;
}

export function getHingeAngle(): HingeAngleReading | null {
  if (!stopHinge) {
    try {
      acceptAngle(source().getHingeAngle() ?? null);
    } catch {
      acceptAngle(null);
    }
  }
  return hingeAngle;
}

/** Starts the hinge angle stream for the first listener and stops it after the last one leaves. */
export function subscribeHingeAngle(listener: () => void): () => void {
  hingeListeners.add(listener);
  if (!stopHinge) {
    getHingeAngle();
    try {
      stopHinge = source().observeHingeAngle((reading) => {
        if (!acceptAngle(reading)) return;
        for (const notify of [...hingeListeners]) notify();
      });
    } catch {
      stopHinge = () => {};
    }
  }
  return () => {
    hingeListeners.delete(listener);
    if (hingeListeners.size === 0 && stopHinge) {
      const stop = stopHinge;
      stopHinge = undefined;
      stop();
    }
  };
}

/**
 * Replaces the native module, for tests and previews. Pass undefined to go back to the device.
 * Active subscriptions move to the new source and every listener is notified.
 */
export function setWindowLayoutSource(next: WindowLayoutSource | undefined) {
  stopLayout?.();
  stopHinge?.();
  stopLayout = undefined;
  stopHinge = undefined;
  overrideSource = next;
  state = undefined;
  layout = undefined;
  hingeAngle = null;
  const layoutSubscribers = [...layoutListeners];
  const hingeSubscribers = [...hingeListeners];
  layoutListeners.clear();
  hingeListeners.clear();
  // Re-subscribing restarts the native observers on the new source.
  for (const listener of layoutSubscribers) subscribeWindowLayout(listener);
  for (const listener of hingeSubscribers) subscribeHingeAngle(listener);
  for (const listener of layoutSubscribers) listener();
  for (const listener of hingeSubscribers) listener();
}
