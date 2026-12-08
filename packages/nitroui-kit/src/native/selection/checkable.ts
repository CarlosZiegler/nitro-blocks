import { type ActionSource, type ValueOptions } from "../../core";
import { createValueStore } from "../../core/value-store";

export function createCheckable<Value extends boolean | "mixed">(
  options: () => ValueOptions<Value>,
  next: (checked: Value) => Value,
  fallback: Value,
  changed: () => void,
) {
  const value = createValueStore(options, fallback);

  function setChecked(checked: Value, source: ActionSource = "api") {
    const status = value.change(checked, source);
    if (status === "accepted" || status === "requested" || source === "user") changed();
    return status;
  }

  return {
    snapshot: value.snapshot,
    get: value.get,
    actions: {
      setChecked,
      toggle: (source: ActionSource = "api") => setChecked(next(value.get()), source),
    },
  };
}
