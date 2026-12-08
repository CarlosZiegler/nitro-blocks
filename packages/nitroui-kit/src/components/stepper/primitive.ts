import {
  definePrimitive,
  type ActionSource,
  type ChangeStatus,
  type ValueOptions,
} from "../../core";
import { createValueStore } from "../../core/value-store";

export type StepperRange = { min: number; max: number; step: number };
export type StepperVariant = "default" | "outlined";
export type StepperSize = "sm" | "md" | "lg";

export type StepperState = StepperRange & {
  disabled: boolean;
  wraps: boolean;
  value: number;
  canIncrement: boolean;
  canDecrement: boolean;
};

export type StepperActions = {
  setValue(value: number, source?: ActionSource): ChangeStatus;
  increment(source?: ActionSource): ChangeStatus;
  decrement(source?: ActionSource): ChangeStatus;
};

export type StepperOptions = Omit<ValueOptions<number>, "onValueCommit"> & {
  min?: number;
  max?: number;
  step?: number;
  wraps?: boolean;
};

export const stepperPrimitive = definePrimitive<StepperState, StepperActions>()({
  parts: ["root", "label", "hint", "value", "control"],
});

function rounded(value: number) {
  return Number(value.toPrecision(15));
}

export function getStepperRange(options: StepperOptions): StepperRange {
  const min = options.min !== undefined && Number.isFinite(options.min) ? options.min : 0;
  const max = options.max ?? min + 100;
  const span = max - min;
  if (!Number.isFinite(span) || span <= 0) return { min: 0, max: 100, step: 1 };
  const step =
    options.step !== undefined && Number.isFinite(options.step) && options.step > 0
      ? Math.min(options.step, span)
      : 1;
  return { min, max, step };
}

export function clampStepperValue(input: number, { min, max, step }: StepperRange): number {
  if (!Number.isFinite(input) || input <= min) return min;
  if (input >= max) return max;
  const snapped = Math.max(
    min,
    Math.min(max, rounded(min + Math.round((input - min) / step) * step)),
  );
  return max - input < Math.abs(input - snapped) ? max : snapped;
}

export function nextStepperValue(
  current: number,
  direction: 1 | -1,
  range: StepperRange,
  wraps: boolean,
): number {
  if (direction > 0) {
    if (current >= range.max) return wraps ? range.min : range.max;
    const position = rounded((current - range.min) / range.step);
    const next = rounded(range.min + (Math.floor(position) + 1) * range.step);
    return Math.min(range.max, next);
  }
  if (current <= range.min) return wraps ? range.max : range.min;
  const position = rounded((current - range.min) / range.step);
  const next = rounded(range.min + (Math.ceil(position) - 1) * range.step);
  return Math.max(range.min, next);
}

export function createStepperModel(options: () => StepperOptions, changed = () => {}) {
  const range = () => getStepperRange(options());
  const value = createValueStore(() => {
    const current = options();
    const bounds = range();
    return {
      ...current,
      value: current.value === undefined ? undefined : clampStepperValue(current.value, bounds),
      defaultValue:
        current.defaultValue === undefined
          ? undefined
          : clampStepperValue(current.defaultValue, bounds),
    };
  }, range().min);

  const get = (bounds: StepperRange = range()) => clampStepperValue(value.get(), bounds);

  function set(input: number, source: ActionSource = "api") {
    const next = clampStepperValue(input, range());
    const status: ChangeStatus = options().disabled
      ? "disabled"
      : Number.isFinite(input)
        ? value.change(next, source)
        : "refused";
    if (source === "user" || status === "accepted" || status === "requested") changed();
    return { status, next };
  }

  function step(direction: 1 | -1, source: ActionSource = "api") {
    const current = options();
    if (current.disabled) return { status: "disabled" as const, next: get() };
    const next = nextStepperValue(get(), direction, range(), Boolean(current.wraps));
    return set(next, source);
  }

  return {
    snapshot: value.snapshot,
    get,
    set,
    step,
    actions: {
      setValue: (input, source) => set(input, source).status,
      increment: (source) => step(1, source).status,
      decrement: (source) => step(-1, source).status,
    } satisfies StepperActions,
  };
}
