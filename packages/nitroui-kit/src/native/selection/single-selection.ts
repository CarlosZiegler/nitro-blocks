import { type ActionSource, type ValueOptions } from "../../core";
import { createValueStore } from "../../core/value-store";

export type SelectionOption = { value: string; label: string; disabled?: boolean };
export type SelectionOptions = ValueOptions<string> & { options: readonly SelectionOption[] };

export function selectedValue(options: readonly SelectionOption[], value: string | undefined) {
  return options.some((option) => option.value === value)
    ? value
    : options.find((option) => !option.disabled)?.value;
}

export function createSingleSelection(options: () => SelectionOptions, changed: () => void) {
  const value = createValueStore<string | undefined>(
    () => {
      const current = options();
      return {
        ...current,
        onValueChange: (value, details) => {
          if (value !== undefined) current.onValueChange?.(value, details);
        },
        onValueCommit: undefined,
      };
    },
    selectedValue(options().options, undefined),
  );
  const get = () => selectedValue(options().options, value.get());

  function select(key: string, source: ActionSource = "api") {
    const current = options();
    const option = current.options.find((item) => item.value === key);
    if (source === "user") changed();
    if (current.disabled || option?.disabled) return "disabled";
    if (!option) return "unavailable";
    if (key === (current.value ?? get())) return "accepted";

    const status = value.change(key, source);
    if (source !== "user" && (status === "accepted" || status === "requested")) changed();
    return status;
  }

  return {
    snapshot: value.snapshot,
    get,
    isCurrent: (key: string | undefined) => Object.is(value.get(), key),
    actions: { select },
  };
}
