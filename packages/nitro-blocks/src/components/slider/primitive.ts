import {
  actionDetails,
  definePrimitive,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
  type ValueOptions,
} from "../../core";
import { createValueStore } from "../../core/value-store";

export type SliderRange = { min: number; max: number; step?: number };
export type SliderState = SliderRange & { disabled: boolean; value: number };
export type SliderActions = {
  setValue(value: number, source?: ActionSource): ChangeStatus;
  increment(source?: ActionSource): ChangeStatus;
  decrement(source?: ActionSource): ChangeStatus;
};
export type SliderOptions = ValueOptions<number> & {
  min?: number;
  max?: number;
  step?: number;
  variant?: "continuous" | "stepped";
};

export const sliderPrimitive = definePrimitive<SliderState, SliderActions>()({
  parts: ["root", "label", "track", "thumb", "value"],
});

export function getSliderRange(options: SliderOptions): SliderRange {
  const min = options.min !== undefined && Number.isFinite(options.min) ? options.min : 0;
  const max = options.max ?? min + 100;
  const span = max - min;
  if (!Number.isFinite(span) || span <= 0)
    return { min: 0, max: 100, step: options.variant === "stepped" ? 1 : undefined };
  const step =
    options.variant === "continuous"
      ? undefined
      : (options.step ?? (options.variant === "stepped" ? 1 : undefined));
  return {
    min,
    max,
    step:
      step !== undefined && Number.isFinite(step) && step > 0 ? Math.min(step, span) : undefined,
  };
}

function rounded(value: number) {
  return Number(value.toPrecision(15));
}

export function clampSliderValue(input: number, { min, max, step }: SliderRange) {
  if (!Number.isFinite(input) || input <= min) return min;
  if (input >= max) return max;
  if (step === undefined) return input;
  const snapped = Math.max(
    min,
    Math.min(max, rounded(min + Math.round((input - min) / step) * step)),
  );
  return max - input < Math.abs(input - snapped) ? max : snapped;
}

type SliderChange = { status: ChangeStatus; next: number };
type SettleSliderChange = (status: ChangeStatus, expected: number) => ActionStatus | Promise<ActionStatus>;

export function createSliderModel(
  options: () => SliderOptions,
  changed = () => {},
  settle: SettleSliderChange = () => "refused",
) {
  const range = () => getSliderRange(options());
  const value = createValueStore(() => {
    const current = options();
    const bounds = range();
    return {
      ...current,
      value: current.value === undefined ? undefined : clampSliderValue(current.value, bounds),
      defaultValue:
        current.defaultValue === undefined
          ? undefined
          : clampSliderValue(current.defaultValue, bounds),
    };
  }, range().min);
  const get = (bounds: SliderRange = range()) => clampSliderValue(value.get(), bounds);
  let drag: { initial: number; lastPosition: number; final?: SliderChange } | undefined;

  function change(next: number, source: ActionSource, notifyUnchanged: boolean): SliderChange {
    const current = options();
    let status: ChangeStatus;
    if (current.disabled) {
      status = "disabled";
    } else if (notifyUnchanged && Object.is(next, value.get())) {
      // Returning to the committed value can supersede an earlier controlled drag request.
      const details = actionDetails(source);
      current.onValueChange?.(next, details);
      status = details.defaultPrevented ? "refused" : "accepted";
    } else {
      status = value.change(next, source);
    }
    if (source === "user" || status === "requested" || status === "accepted") changed();
    return { status, next };
  }

  function finish(initial: number, result: SliderChange, source: ActionSource) {
    const { status, next } = result;
    const commit = () => {
      if (!options().disabled && !Object.is(initial, next)) {
        options().onValueCommit?.(next, actionDetails(source));
      }
    };
    if (status === "accepted" || (status === "requested" && Object.is(next, get()))) {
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

  function set(input: number, source: ActionSource = "api", notifyUnchanged = true) {
    const initial = get();
    if (!Number.isFinite(input)) {
      const status = options().disabled ? "disabled" as const : "refused" as const;
      return { status, next: initial, settled: status };
    }
    const result = change(clampSliderValue(input, range()), source, notifyUnchanged);
    return { ...result, settled: finish(initial, result, source) };
  }

  function adjust(direction: 1 | -1, source: ActionSource = "api") {
    const bounds = range();
    const current = get();
    if (bounds.step === undefined) {
      return set(rounded(current + (direction * (bounds.max - bounds.min)) / 100), source, false);
    }
    const position = rounded((current - bounds.min) / bounds.step);
    const index = direction > 0 ? Math.floor(position) + 1 : Math.ceil(position) - 1;
    return set(rounded(bounds.min + index * bounds.step), source, false);
  }

  return {
    snapshot: value.snapshot,
    get,
    set,
    adjust,
    actions: {
      setValue: (input, source) => set(input, source).status,
      increment: (source) => adjust(1, source).status,
      decrement: (source) => adjust(-1, source).status,
    } satisfies SliderActions,
    startDrag() {
      if (!drag && !options().disabled) {
        const initial = get();
        drag = { initial, lastPosition: initial };
      }
    },
    changePosition(position: number) {
      const bounds = range();
      const raw = bounds.min + position * (bounds.max - bounds.min);
      const interaction = drag;
      if (!interaction) return set(raw, "user", false);
      if (!Number.isFinite(raw) || options().disabled) return;

      const next = clampSliderValue(raw, bounds);
      if (Object.is(next, interaction.lastPosition)) return;
      interaction.lastPosition = next;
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
        finish(interaction.initial, interaction.final, "user");
      }
      changed();
    },
  };
}
