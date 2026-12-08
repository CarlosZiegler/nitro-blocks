import {
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ChangeStatus,
} from "../../core";
import { createValueStore } from "../../core/value-store";
import type { SettleChange } from "../../core/use-settle-change";

export type ToggleButtonState = { disabled: boolean; pressed: boolean };
export type ToggleButtonActions = {
  toggle(source?: ActionSource): ChangeStatus;
  setPressed(pressed: boolean, source?: ActionSource): ChangeStatus;
};
export type ToggleButtonGroupActions = {
  /** Presses or releases one item, following the selection mode. */
  toggle(key: string, source?: ActionSource): ChangeStatus;
  /** Replaces the pressed items. Single selection takes at most one key. */
  select(keys: readonly string[], source?: ActionSource): ChangeStatus;
};
export type SelectionMode = "single" | "multiple";
export type ToggleButtonGroupState = { disabled: boolean; value: readonly string[] };

export const toggleButtonPrimitive = definePrimitive<ToggleButtonState, ToggleButtonActions>()({
  parts: ["root", "icon", "label"],
});
export const toggleButtonGroupPrimitive = definePrimitive<ToggleButtonGroupState, ToggleButtonGroupActions>()({
  parts: ["group"],
});

export type ToggleOptions = {
  pressed?: boolean;
  defaultPressed?: boolean;
  disabled?: boolean;
  onPressedChange?: (pressed: boolean, details: ActionDetails) => void;
};

/** One pressed or unpressed value. `changed` re-renders the owner after an uncontrolled change. */
export function createToggleModel(options: () => ToggleOptions, changed: () => void) {
  const { get, actions } = createToggleStore(options, changed);
  return { get, actions };
}

export function createToggleStore(options: () => ToggleOptions, changed = () => {}) {
  const value = createValueStore<boolean>(() => {
    const current = options();
    return {
      value: current.pressed,
      defaultValue: current.defaultPressed,
      disabled: current.disabled,
      onValueChange: current.onPressedChange,
    };
  }, false);
  const set = (pressed: boolean, source: ActionSource): ChangeStatus => {
    const before = value.get();
    const status = value.change(pressed, source);
    if (status === "accepted" && value.get() !== before) changed();
    return status;
  };
  return {
    snapshot: value.snapshot,
    get: value.get,
    actions: {
      toggle: (source = "api") => set(!value.get(), source),
      setPressed: (pressed, source = "api") => set(pressed, source),
    } satisfies ToggleButtonActions,
  };
}

type ToggleItemOptions = {
  key?: string;
  disabled?: boolean;
  member?: {
    disabled: boolean;
    get(): readonly string[];
    toggle: ToggleButtonGroupActions["toggle"];
  };
};

/** Route the item's controller to its group when one owns the pressed state. */
export function createToggleItemController(
  model: ReturnType<typeof createToggleModel>,
  options: () => ToggleItemOptions,
) {
  const read = () => {
    const { member, key } = options();
    return member && key !== undefined ? member.get().includes(key) : model.get();
  };
  const set = (next: boolean, source: ActionSource): ChangeStatus => {
    const { member, key, disabled } = options();
    if (!member || key === undefined) return model.actions.setPressed(next, source);
    if (disabled || member.disabled) return "disabled";
    return member.get().includes(key) === next ? "accepted" : member.toggle(key, source);
  };
  const controller: ToggleButtonActions = {
    toggle: (source = "api") => set(!read(), source),
    setPressed: (next, source = "api") => set(next, source),
  };
  return { controller, read };
}

/** Play touch feedback only after a selection change takes effect. */
export function notifyToggleSelection(
  before: boolean,
  status: ChangeStatus,
  read: () => boolean,
  settle: SettleChange,
  notify: () => void,
): void | Promise<void> {
  if (status === "accepted" && read() !== before) notify();
  if (status === "requested") {
    return settle(status, !before, read).then((result) => {
      if (result === "accepted") notify();
    });
  }
}

/** The same keys in any order. */
export function sameKeys(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((key) => b.includes(key));
}

/** A comparable form of a key set, for settling controlled requests. */
export function keysIdentity(keys: readonly string[]): string {
  return JSON.stringify([...keys].sort());
}

export function selectionKeys(keys: readonly string[], mode: SelectionMode): readonly string[] {
  if (mode === "single") return keys.length > 1 ? keys.slice(0, 1) : keys;
  const unique = new Set(keys);
  return unique.size === keys.length ? keys : [...unique];
}

/** The pressed keys after a press on `key`. */
export function toggledKeys(
  current: readonly string[],
  key: string,
  mode: SelectionMode,
  disallowEmptySelection: boolean,
): readonly string[] {
  const pressed = current.includes(key);
  if (mode === "single") return pressed ? (disallowEmptySelection ? current : []) : [key];
  if (!pressed) return [...current, key];
  const next = current.filter((item) => item !== key);
  return next.length === 0 && disallowEmptySelection ? current : next;
}

export type ToggleGroupOptions = {
  selectionMode: SelectionMode;
  value?: readonly string[];
  defaultValue?: readonly string[];
  disabled?: boolean;
  disallowEmptySelection?: boolean;
  onValueChange?: (value: readonly string[], details: ActionDetails) => void;
};

export type ToggleGroupItems = {
  has(key: string): boolean;
  isDisabled(key: string): boolean;
};

/**
 * The pressed keys of a group. Items register themselves; requests for unknown keys are
 * `unavailable`, for disabled items `disabled`, and a selection the mode cannot hold `refused`.
 */
export function createToggleGroupModel(
  options: () => ToggleGroupOptions,
  items: ToggleGroupItems,
  changed: () => void,
) {
  const { get, actions } = createToggleGroupStore(options, items, changed);
  return { get, actions };
}

export function createToggleGroupStore(
  options: () => ToggleGroupOptions,
  items: ToggleGroupItems,
  changed = () => {},
) {
  const value = createValueStore<readonly string[]>(() => {
    const current = options();
    return {
      ...current,
      value: current.value && selectionKeys(current.value, current.selectionMode),
      defaultValue: current.defaultValue && selectionKeys(current.defaultValue, current.selectionMode),
    };
  }, []);
  const get = () => selectionKeys(value.get(), options().selectionMode);

  const change = (next: readonly string[], source: ActionSource): ChangeStatus => {
    const current = options();
    if (current.disabled) return "disabled";
    if (current.disallowEmptySelection && next.length === 0) return "refused";
    const before = get();
    if (sameKeys(next, before)) return "accepted";
    const added = next.some((key) => !before.includes(key) && items.isDisabled(key));
    const removed = before.some((key) => !next.includes(key) && items.isDisabled(key));
    if (added || removed) return "disabled";
    const status = value.change(next, source);
    if (status === "accepted" && current.value === undefined) changed();
    return status === "requested" && sameKeys(next, get()) ? "accepted" : status;
  };

  const actions: ToggleButtonGroupActions = {
    toggle(key, source = "api") {
      const { selectionMode, disabled } = options();
      if (disabled) return "disabled";
      if (!items.has(key)) return "unavailable";
      if (items.isDisabled(key)) return "disabled";
      return change(toggledKeys(get(), key, selectionMode, false), source);
    },
    select(keys, source = "api") {
      const next = [...new Set(keys)];
      if (!next.every((key) => items.has(key))) return "unavailable";
      const { selectionMode } = options();
      if (selectionMode === "single" && next.length > 1) return "refused";
      return change(next, source);
    },
  };

  return { snapshot: value.snapshot, get, actions };
}
