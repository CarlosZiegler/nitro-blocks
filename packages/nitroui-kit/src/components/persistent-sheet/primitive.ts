import {
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ChangeStatus,
} from "../../core";
import { createValueStore } from "../../core/value-store";
/** The native shape of a snap point: exactly one field is above zero. */
export type PersistentSheetNativeDetent = { fraction: number; points: number };

/**
 * A resting height: a fraction of the container (above zero, at most one) or a fixed height in
 * points. Fractions suit `half` and `full`; points suit a `peek` that shows a header.
 */
export type PersistentSheetSnapPoint = number | { readonly points: number };

/** Why the sheet moved. `command` covers the controller and agent actions. */
export type PersistentSheetReason =
  | "drag"
  | "handle"
  | "scrim"
  | "keyboard"
  | "escape"
  | "accessibility"
  | "command";

export interface PersistentSheetChangeDetails extends ActionDetails {
  readonly reason: PersistentSheetReason;
}

export type PersistentSheetState = {
  /** The detent the sheet rests at or is moving to. */
  index: number;
  /** Number of detents. */
  count: number;
  /** At the highest detent. */
  expanded: boolean;
  disabled: boolean;
};

export type PersistentSheetActions = {
  /** Moves to the detent at `index` (zero is the lowest). */
  snapTo(index: number, source?: ActionSource): ChangeStatus;
  /** Moves to the highest detent. */
  expand(source?: ActionSource): ChangeStatus;
  /** Moves to the lowest detent. */
  collapse(source?: ActionSource): ChangeStatus;
};

export type PersistentSheetOptions = {
  /** Increasing resting heights, lowest first. Defaults to a 120 pt peek, half and full. */
  snapPoints?: readonly PersistentSheetSnapPoint[];
  /** Controlled detent index. */
  value?: number;
  /** Initial detent index when uncontrolled. Defaults to 0, the peek. */
  defaultValue?: number;
  /** Stops the drag, the handle, the scrim tap and escape. Commands still apply. */
  disabled?: boolean;
  /** A move to another detent was requested; `details.preventDefault()` declines it. */
  onValueChange?: (index: number, details: PersistentSheetChangeDetails) => void;
};

export const defaultPersistentSheetSnapPoints: readonly PersistentSheetSnapPoint[] = [
  { points: 120 },
  0.5,
  1,
];

export const persistentSheetPrimitive = definePrimitive<PersistentSheetState, PersistentSheetActions>()({
  parts: ["root", "content", "handle", "title", "follow", "scrim"],
});

const nativeReasons: readonly PersistentSheetReason[] = [
  "drag",
  "handle",
  "scrim",
  "keyboard",
  "escape",
  "accessibility",
];

/** Maps a reason the native sheet reported; anything unknown counts as a drag. */
export function persistentSheetReason(reason: string): PersistentSheetReason {
  return nativeReasons.find((known) => known === reason) ?? "drag";
}

/**
 * Validates snap points and converts them for the native sheet. Fractions must increase among
 * themselves, and so must point heights; the native sheet keeps a mixed list increasing once it
 * knows the container height.
 */
export function resolvePersistentSheetSnapPoints(
  snapPoints: readonly PersistentSheetSnapPoint[] = defaultPersistentSheetSnapPoints,
): PersistentSheetNativeDetent[] {
  if (!snapPoints.length) throw new RangeError("PersistentSheet needs at least one snap point.");
  let fraction = 0;
  let points = 0;
  return snapPoints.map((point) => {
    if (typeof point === "number") {
      if (!Number.isFinite(point) || point <= 0 || point > 1 || point <= fraction) {
        throw new RangeError("PersistentSheet fractions must increase, above zero and at most one.");
      }
      fraction = point;
      return { fraction: point, points: 0 };
    }
    if (!Number.isFinite(point.points) || point.points <= 0 || point.points <= points) {
      throw new RangeError("PersistentSheet point heights must be increasing and above zero.");
    }
    points = point.points;
    return { fraction: 0, points: point.points };
  });
}

/** Every detent needs a spoken name for the handle's value. */
export function assertPersistentSheetLabels(count: number, labels: readonly string[]) {
  if (labels.length !== count) {
    throw new RangeError("PersistentSheet needs one detent label per snap point.");
  }
}

export function clampPersistentSheetIndex(index: number, count: number) {
  if (!Number.isFinite(index)) return 0;
  return Math.min(Math.max(Math.round(index), 0), Math.max(count - 1, 0));
}

/**
 * The sheet's value: one detent index, controlled or not. Every change carries its source and
 * reason. `sync` runs after a change the owner did not take, so the native sheet returns to the
 * committed detent.
 */
export function createPersistentSheetModel(options: () => PersistentSheetOptions, sync: () => void) {
  let mounted = false;
  const count = () => (options().snapPoints ?? defaultPersistentSheetSnapPoints).length;
  const store = createValueStore<number>(() => {
    const current = options();
    const total = count();
    const onValueChange = current.onValueChange;
    return {
      value: current.value === undefined ? undefined : clampPersistentSheetIndex(current.value, total),
      defaultValue:
        current.defaultValue === undefined ? undefined : clampPersistentSheetIndex(current.defaultValue, total),
      disabled: false,
      onValueChange: onValueChange
        ? (next, details) => onValueChange(next, details as PersistentSheetChangeDetails)
        : undefined,
    };
  }, 0);

  function change(index: number, source: ActionSource, why: PersistentSheetReason): ChangeStatus {
    if (!mounted) return "unavailable";
    if (!Number.isInteger(index) || index < 0 || index >= count()) return "refused";
    // Commands from the controller and the agent still apply while the person cannot drag.
    if (options().disabled && why !== "command") {
      sync();
      return "disabled";
    }
    const status = store.change(index, source, why);
    if (status === "refused") sync();
    return status;
  }

  const actions: PersistentSheetActions = {
    snapTo: (index, source = "api") => change(index, source, "command"),
    expand: (source = "api") => change(count() - 1, source, "command"),
    collapse: (source = "api") => change(0, source, "command"),
  };

  return {
    actions,
    snapshot: store.snapshot,
    read: () => clampPersistentSheetIndex(store.get(), count()),
    count,
    reconcileDetents() {
      const local = store.snapshot.getSnapshot();
      store.snapshot.set(clampPersistentSheetIndex(local, count()));
    },
    /** A detent the person chose in the native sheet. */
    nativeChange: (index: number, why: PersistentSheetReason) => change(index, "user", why),
    mount() {
      mounted = true;
      return () => {
        mounted = false;
      };
    },
  };
}

export type PersistentSheetModel = ReturnType<typeof createPersistentSheetModel>;
