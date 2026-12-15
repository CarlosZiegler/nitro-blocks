import {
  actionDetails,
  definePrimitive,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
  type ValueOptions,
} from "../../core";
import { createSnapshotStore, createValueStore } from "../../core/value-store";

export type RangeValue = readonly [number, number];
export type RangeThumb = "min" | "max";
export type RangeSliderVariant = "continuous" | "stepped";
export type RangeSliderSize = "sm" | "md" | "lg";

export interface RangeSliderBounds {
  min: number;
  max: number;
  step?: number;
  minDistance: number;
}

export interface RangeSliderState extends RangeSliderBounds {
  disabled: boolean;
  value: RangeValue;
  openEndedMax: boolean;
  isMaxOpenEnded: boolean;
  activeThumb: RangeThumb | null;
}

export interface RangeSliderActions {
  setRange(value: RangeValue, source?: ActionSource): ChangeStatus;
  setMin(value: number, source?: ActionSource): ChangeStatus;
  setMax(value: number, source?: ActionSource): ChangeStatus;
  incrementMin(source?: ActionSource): ChangeStatus;
  decrementMin(source?: ActionSource): ChangeStatus;
  incrementMax(source?: ActionSource): ChangeStatus;
  decrementMax(source?: ActionSource): ChangeStatus;
  reset(source?: ActionSource): ChangeStatus;
}

export interface RangeFormatContext {
  bound: RangeThumb;
  openEnded: boolean;
}

export interface RangeSliderOptions extends ValueOptions<RangeValue> {
  min?: number;
  max?: number;
  step?: number;
  /** Minimum separation between the two thumbs. Defaults to `step ?? 0`. */
  minDistance?: number;
  /** When true and the upper value equals `max`, formats max as open-ended (e.g. `"1400+"`). */
  openEndedMax?: boolean;
  /** Suffix appended when `openEndedMax` is active at `max`. Defaults to `"+"`. */
  openEndedMaxSuffix?: string;
  variant?: RangeSliderVariant;
  /**
   * When touch drags notify the owner. `"commit"` (default) fires `onValueChange` and
   * `onValueCommit` once, with the final tuple, when the finger lifts; the thumb, readout and
   * tooltip still follow the finger. `"live"` also fires `onValueChange` for every changed
   * snapped tuple during the drag, then `onValueCommit` once on release. Accessibility, field,
   * controller and agent adjustments are single steps and always notify immediately.
   */
  updateOn?: "live" | "commit";
}

export const rangeSliderPrimitive = definePrimitive<RangeSliderState, RangeSliderActions>()({
  parts: [
    "root",
    "label",
    "value",
    "track",
    "histogram",
    "thumb",
    "tooltip",
    "fields",
    "minField",
    "maxField",
  ],
});

function rounded(value: number) {
  return Number(value.toPrecision(15));
}

export function rangesEqual(a: RangeValue, b: RangeValue): boolean {
  return Object.is(a[0], b[0]) && Object.is(a[1], b[1]);
}

export function getRangeSliderBounds(options: RangeSliderOptions): RangeSliderBounds {
  const min = options.min !== undefined && Number.isFinite(options.min) ? options.min : 0;
  const rawMax = options.max !== undefined && Number.isFinite(options.max) ? options.max : min + 100;
  const span = rawMax - min;
  if (!Number.isFinite(span) || span <= 0) {
    const step = options.variant === "stepped" ? 1 : undefined;
    return { min: 0, max: 100, step, minDistance: step ?? 0 };
  }
  const rawStep =
    options.variant === "continuous"
      ? undefined
      : (options.step ?? (options.variant === "stepped" ? 1 : undefined));
  const step =
    rawStep !== undefined && Number.isFinite(rawStep) && rawStep > 0
      ? Math.min(rawStep, span)
      : undefined;
  const rawDistance =
    options.minDistance !== undefined && Number.isFinite(options.minDistance)
      ? Math.max(0, options.minDistance)
      : (step ?? 0);
  return {
    min,
    max: rawMax,
    step,
    minDistance: Math.min(rawDistance, span),
  };
}

/**
 * Mirrors native `snapNormalized`. `value` and `stepFraction` are fractions of the track in `[0, 1]`.
 * The upper endpoint wins when the span is not an exact multiple of the step.
 */
export function snapNormalizedPosition(value: number, stepFraction: number): number {
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.max(0, Math.min(1, value));
  if (!(stepFraction > 1e-6)) return clamped;
  const snapped = Math.round(clamped / stepFraction) * stepFraction;
  if (Math.abs(1 - clamped) < Math.abs(clamped - snapped)) return 1;
  return Math.max(0, Math.min(1, snapped));
}

function snapSingle(input: number, { min, max, step }: RangeSliderBounds): number {
  if (!Number.isFinite(input) || input <= min) return min;
  if (input >= max) return max;
  if (step === undefined) return input;
  const snapped = Math.max(
    min,
    Math.min(max, rounded(min + Math.round((input - min) / step) * step)),
  );
  return max - input < Math.abs(input - snapped) ? max : snapped;
}

/**
 * Clamps `[low, high]` to `[min, max]`, snaps to `step`, and enforces `high - low >= minDistance`
 * so the two thumbs can never cross.
 */
export function clampRangeValue(
  input: RangeValue,
  bounds: RangeSliderBounds,
  anchor?: RangeThumb,
): RangeValue {
  const { min, max, minDistance } = bounds;
  let low = snapSingle(input[0], bounds);
  let high = snapSingle(input[1], bounds);

  if (anchor === "min") {
    const maxLow = Math.max(min, rounded(high - minDistance));
    low = Math.min(low, snapSingle(maxLow, bounds));
    if (low > high - minDistance) low = Math.max(min, rounded(high - minDistance));
  } else if (anchor === "max") {
    const minHigh = Math.min(max, rounded(low + minDistance));
    high = Math.max(high, snapSingle(minHigh, bounds));
    if (high < low + minDistance) high = Math.min(max, rounded(low + minDistance));
  } else {
    if (low > high) {
      const mid = snapSingle((low + high) / 2, bounds);
      low = mid;
      high = mid;
    }
    if (high - low < minDistance) {
      high = Math.min(max, rounded(low + minDistance));
      if (high - low < minDistance) {
        low = Math.max(min, rounded(high - minDistance));
      }
    }
  }
  return [low, high] as const;
}

/** Normalizes non-negative histogram bucket counts into `[0, 1]` heights for the native host. */
export function normalizeHistogram(bins?: readonly number[]): number[] {
  if (!bins?.length) return [];
  let peak = 0;
  for (const bin of bins) {
    if (Number.isFinite(bin) && bin > peak) peak = bin;
  }
  if (peak <= 0) return bins.map(() => 0);
  return bins.map((bin) => (Number.isFinite(bin) && bin > 0 ? Math.min(1, bin / peak) : 0));
}

/** Formats one bound, appending `openEndedMaxSuffix` (default `"+"`) when max is open-ended. */
export function formatRangeBound(
  value: number,
  context: RangeFormatContext,
  options?: { prefix?: string; suffix?: string; openEndedMaxSuffix?: string },
): string {
  const prefix = options?.prefix ?? "";
  const suffix = options?.suffix ?? "";
  const openSuffix = context.openEnded ? (options?.openEndedMaxSuffix ?? "+") : "";
  const formattedNumber = Number.isInteger(value) ? String(value) : String(rounded(value));
  return `${prefix}${formattedNumber}${suffix}${openSuffix}`;
}

/** Parses a user-edited numeric bound string (strips currency symbols, spaces, commas, trailing `+`). */
export function parseRangeInput(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/\++$/, "").replace(/[^\d.,-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === "." || cleaned === ",") return null;

  // Distinguish thousands separators (e.g. "1,400") from decimal comma (e.g. "12,5").
  let normalized = cleaned;
  const commaCount = (cleaned.match(/,/g) ?? []).length;
  const dotCount = (cleaned.match(/\./g) ?? []).length;
  if (commaCount > 0 && dotCount > 0) {
    normalized = cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned.replace(/,/g, "");
  } else if (commaCount === 1 && !dotCount) {
    const afterComma = cleaned.slice(cleaned.indexOf(",") + 1);
    normalized = afterComma.length === 3 ? cleaned.replace(",", "") : cleaned.replace(",", ".");
  } else if (commaCount > 1) {
    normalized = cleaned.replace(/,/g, "");
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

type RangeChange = { status: ChangeStatus; next: RangeValue };
type SettleRangeChange = (
  status: ChangeStatus,
  expected: RangeValue,
) => ActionStatus | Promise<ActionStatus>;

export function createRangeSliderModel(
  options: () => RangeSliderOptions,
  changed = () => {},
  settle: SettleRangeChange = () => "refused",
) {
  const bounds = () => getRangeSliderBounds(options());
  const initialBounds = bounds();

  const valueStore = createValueStore<RangeValue>(() => {
    const current = options();
    const b = bounds();
    return {
      ...current,
      value: current.value === undefined ? undefined : clampRangeValue(current.value, b),
      defaultValue:
        current.defaultValue === undefined
          ? undefined
          : clampRangeValue(current.defaultValue, b),
    };
  }, [initialBounds.min, initialBounds.max] as const);

  // Transient tuple under the finger while a touch drag is active, `null` otherwise. The
  // readout, tooltip, accessibility values and native writes show it instead of the committed
  // value, so a commit-mode drag (or a controlled owner that has not caught up yet) never
  // writes a stale tuple back into the native thumb.
  const dragStore = createSnapshotStore<RangeValue | null>(null);

  const get = (b: RangeSliderBounds = bounds()): RangeValue => clampRangeValue(valueStore.get(), b);
  let drag:
    | {
        initial: RangeValue;
        lastValue: RangeValue;
        thumb: RangeThumb;
        /** The native host has reported where the finger is during this drag. */
        reported: boolean;
        final?: RangeChange;
      }
    | undefined;

  function change(
    next: RangeValue,
    source: ActionSource,
    notifyUnchanged: boolean,
  ): RangeChange {
    const current = options();
    const committed = get();
    let status: ChangeStatus;
    if (current.disabled) {
      status = "disabled";
    } else if (rangesEqual(next, committed)) {
      if (notifyUnchanged) {
        const details = actionDetails(source);
        current.onValueChange?.(next, details);
        status = details.defaultPrevented ? "refused" : "accepted";
      } else {
        status = "accepted";
      }
    } else {
      status = valueStore.change(next, source);
    }
    // A user drag already publishes the uncontrolled snapshot. Skip the extra reconcile so a
    // controlled owner does not write a stale value back into the native control mid-gesture.
    const userDrag = drag !== undefined && source === "user";
    if (!userDrag && (source === "user" || status === "requested" || status === "accepted")) changed();
    return { status, next };
  }

  function finish(initial: RangeValue, result: RangeChange, source: ActionSource) {
    const { status, next } = result;
    const commit = () => {
      if (!options().disabled && !rangesEqual(initial, next)) {
        options().onValueCommit?.(next, actionDetails(source));
      }
    };
    if (status === "accepted" || (status === "requested" && rangesEqual(next, get()))) {
      commit();
      return "accepted" as const;
    }
    if (status !== "requested") return status;
    const settled = settle(status, next);
    const complete = (outcome: ActionStatus) => {
      if (outcome === "accepted") commit();
      return outcome;
    };
    return typeof settled === "string" ? complete(settled) : settled.then(complete);
  }

  function setRange(
    input: RangeValue,
    source: ActionSource = "api",
    anchor?: RangeThumb,
    notifyUnchanged = true,
  ) {
    const initial = get();
    if (!Number.isFinite(input[0]) || !Number.isFinite(input[1])) {
      const status = options().disabled ? ("disabled" as const) : ("refused" as const);
      return { status, next: initial, settled: status };
    }
    const clamped = clampRangeValue(input, bounds(), anchor);
    const result = change(clamped, source, notifyUnchanged);
    return { ...result, settled: finish(initial, result, source) };
  }

  function setThumb(thumb: RangeThumb, input: number, source: ActionSource = "api") {
    const current = get();
    if (!Number.isFinite(input)) {
      const status = options().disabled ? ("disabled" as const) : ("refused" as const);
      return { status, next: current, settled: status };
    }
    const next: RangeValue = thumb === "min" ? [input, current[1]] : [current[0], input];
    return setRange(next, source, thumb, false);
  }

  function adjust(thumb: RangeThumb, direction: 1 | -1, source: ActionSource = "api") {
    const b = bounds();
    const current = get();
    const currentVal = thumb === "min" ? current[0] : current[1];
    let target: number;
    if (b.step === undefined) {
      target = rounded(currentVal + (direction * (b.max - b.min)) / 100);
    } else {
      const pos = rounded((currentVal - b.min) / b.step);
      const idx = direction > 0 ? Math.floor(pos) + 1 : Math.ceil(pos) - 1;
      target = rounded(b.min + idx * b.step);
    }
    return setThumb(thumb, target, source);
  }

  function reset(source: ActionSource = "api") {
    const b = bounds();
    return setRange([b.min, b.max], source, undefined, false);
  }

  return {
    snapshot: valueStore.snapshot,
    dragSnapshot: dragStore,
    get,
    /** The tuple to display: the transient drag tuple while dragging, else the committed value. */
    displayed: (): RangeValue => dragStore.getSnapshot() ?? get(),
    /**
     * The tuple to write to the native thumbs, or `undefined` while the native host owns them.
     * During a touch drag that has not reported a position yet (always the case with `liveDrag`
     * off, until release) JS only knows the pre-drag tuple; writing it on a parent re-render or
     * a late drag-start render would pull the thumb back from under the finger.
     */
    nativeValue: (): RangeValue | undefined =>
      drag && !drag.reported ? undefined : (dragStore.getSnapshot() ?? get()),
    isCurrent: (expected: RangeValue) => rangesEqual(expected, get()),
    activeThumb: () => drag?.thumb ?? null,
    setRange,
    setThumb,
    adjust,
    reset,
    actions: {
      setRange: (input, source) => setRange(input, source).status,
      setMin: (input, source) => setThumb("min", input, source).status,
      setMax: (input, source) => setThumb("max", input, source).status,
      incrementMin: (source) => adjust("min", 1, source).status,
      decrementMin: (source) => adjust("min", -1, source).status,
      incrementMax: (source) => adjust("max", 1, source).status,
      decrementMax: (source) => adjust("max", -1, source).status,
      reset: (source) => reset(source).status,
    } satisfies RangeSliderActions,
    startDrag(thumb: RangeThumb) {
      if (!drag && !options().disabled) {
        const initial = get();
        drag = { initial, lastValue: initial, thumb, reported: false };
        dragStore.set(initial);
        changed();
      }
    },
    changePositions(lowNorm: number, highNorm: number, thumb: RangeThumb) {
      const b = bounds();
      const span = b.max - b.min;
      const rawLow = b.min + lowNorm * span;
      const rawHigh = b.min + highNorm * span;
      const interaction = drag;
      if (!interaction) return setRange([rawLow, rawHigh], "user", thumb, false);
      if (!Number.isFinite(rawLow) || !Number.isFinite(rawHigh) || options().disabled) return;
      interaction.reported = true;

      const next = clampRangeValue([rawLow, rawHigh], b, thumb);
      if (rangesEqual(next, interaction.lastValue)) return;
      interaction.lastValue = next;
      dragStore.set(next);
      if (options().updateOn !== "live") {
        interaction.final = { status: "accepted", next };
        return { status: "accepted" as const, next };
      }
      const result = change(next, "user", true);
      if (result.status === "accepted" || result.status === "requested") {
        interaction.final = result;
      }
      return result;
    },
    endDrag(completed: boolean) {
      const interaction = drag;
      if (!interaction) return;
      drag = undefined;
      if (completed && interaction.final) {
        if (options().updateOn !== "live") {
          // Apply the released tuple once: onValueChange, then onValueCommit when accepted.
          const applied = change(interaction.final.next, "user", false);
          finish(interaction.initial, applied, "user");
        } else {
          finish(interaction.initial, interaction.final, "user");
        }
      }
      // Clear the transient tuple only after the owner has seen the final value, so the
      // render that follows writes the accepted (or, when refused, the previous) tuple.
      dragStore.set(null);
      changed();
    },
  };
}
