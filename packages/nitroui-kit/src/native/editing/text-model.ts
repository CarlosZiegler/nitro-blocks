import {
  activate,
  actionDetails,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
  type ValueOptions,
} from "../../core";
import { createValueStore } from "../../core/value-store";

export type TextOptions = ValueOptions<string> & {
  maxLength?: number;
  onSubmit?: (value: string, details: ActionDetails) => void;
};

export type TextActions = {
  focus(source?: ActionSource): ActionStatus;
  blur(source?: ActionSource): ActionStatus;
  setValue(value: string, source?: ActionSource): ChangeStatus;
  clear(source?: ActionSource): ChangeStatus;
  submit(source?: ActionSource): ActionStatus;
};

export type EditorHandle = { setValue(value: string): void; focus(): boolean; blur(): boolean };

const LINE_BREAK = /[\n\r\u2028\u2029]/;

/**
 * Length counts UTF-16 units, the unit both native editors use for their limit.
 * A `current` value that is already over the limit can still be edited, as long as it does not grow.
 */
export function fitsText(
  value: string,
  maxLength: number | undefined,
  multiline: boolean,
  current = "",
) {
  if (!multiline && LINE_BREAK.test(value)) return false;
  return maxLength === undefined || value.length <= Math.max(maxLength, current.length);
}

/** A newly shown or replaced error is spoken once. A cleared or unchanged one stays silent. */
export function errorAnnouncement(previous: string | undefined, next: string | undefined) {
  return next && next !== previous ? next : undefined;
}

export type SpokenText = { hint?: string; error?: string };

/** The editor speaks the text on screen: what a part shows comes before the root's own prop. */
export function spokenText(root: SpokenText, shown: SpokenText): SpokenText {
  return { hint: shown.hint ?? root.hint, error: shown.error ?? root.error };
}

/** An owner accepts a request by committing it, or by committing its own version of it. */
export function ownerDecision(expected: string, previous: string, committed: string): ActionStatus {
  return committed === expected || committed !== previous ? "accepted" : "refused";
}

/**
 * One text value for native edits, the controller and the agent.
 * `changed` runs after every request so the native editor returns to the value its owner holds.
 */
export type TextPolicy = {
  normalize(value: string): string;
  prepare(value: string, source: ActionSource): string | undefined;
};

export function createTextModel(
  options: () => TextOptions,
  multiline: boolean,
  editor: () => EditorHandle | null,
  changed: () => void,
  active = () => true,
  policy?: () => TextPolicy | undefined,
) {
  let adopting = false;
  const normalize = (text: string) => policy?.()?.normalize(text) ?? text;
  const value = createValueStore(() => {
    const current = options();
    if (adopting) return {};
    if (!policy?.()) return current;
    return {
      ...current,
      value: current.value === undefined ? undefined : normalize(current.value),
      defaultValue: current.defaultValue === undefined ? undefined : normalize(current.defaultValue),
    };
  }, "");
  const get = () => normalize(value.get());
  let pending: { previous: string; source: ActionSource } | undefined;

  function commit(previous: string, source: ActionSource) {
    const current = get();
    if (previous !== current) options().onValueCommit?.(current, actionDetails(source));
  }

  function reconcile() {
    // When a code's length shrinks, trim the local value permanently.
    if (options().value === undefined && value.get() !== get()) {
      const current = get();
      adopting = true;
      value.change(current, "api");
      adopting = false;
    }
    const request = pending;
    pending = undefined;
    if (request && active()) commit(request.previous, request.source);
  }

  function setValue(next: string, source: ActionSource = "api"): ChangeStatus {
    if (!active()) return "unavailable";
    const current = options();
    const previous = get();
    const rules = policy?.();
    const prepared = rules ? rules.prepare(next, source) : next;
    const status = current.disabled
      ? "disabled"
      : prepared !== undefined && fitsText(prepared, current.maxLength, multiline, previous)
        ? value.change(prepared, source)
        : "refused";
    if (status === "requested") pending = { previous, source };
    if (status === "accepted") commit(previous, source);
    changed();
    return status;
  }

  const actions: TextActions = {
    focus: () => {
      if (!active()) return "unavailable";
      if (options().disabled) return "disabled";
      return editor()?.focus() ? "accepted" : "unavailable";
    },
    blur: () => (active() && editor()?.blur() ? "accepted" : "unavailable"),
    setValue,
    clear: (source = "api") => setValue("", source),
    submit: (source = "api") => {
      if (!active()) return "unavailable";
      const { disabled = false, onSubmit } = options();
      return activate(disabled, source, onSubmit && ((details) => onSubmit(get(), details)));
    },
  };

  return { snapshot: value.snapshot, get, actions, reconcile };
}

export type TextModel = ReturnType<typeof createTextModel>;
