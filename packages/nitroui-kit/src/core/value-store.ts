import { useSyncExternalStore } from "react";
import { actionDetails } from "./action-details";
import type { ActionSource, ChangeStatus, ValueOptions } from "./index";

export function createSnapshotStore<Value>(initial: Value) {
  let current = initial;
  const listeners = new Set<() => void>();
  const getSnapshot = () => current;

  return {
    getSnapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    set(next: Value) {
      if (Object.is(current, next)) return;
      current = next;
      for (const listener of listeners) listener();
    },
  };
}

export type SnapshotSource<Value> = {
  getSnapshot(): Value;
  subscribe(listener: () => void): () => void;
};

export function useValueSnapshot<Value>(source: SnapshotSource<Value>): Value {
  return useSyncExternalStore(source.subscribe, source.getSnapshot, source.getSnapshot);
}

/** The local value is reactive. Imperative reads still resolve against the latest committed owner. */
export function createValueStore<Value>(options: () => ValueOptions<Value>, fallback: Value) {
  const defaultValue = options().defaultValue;
  const snapshot = createSnapshotStore(defaultValue === undefined ? fallback : defaultValue);
  const get = () => {
    const { value } = options();
    return value === undefined ? snapshot.getSnapshot() : value;
  };
  return {
    snapshot,
    get,
    /** `reason`, when given, is added to the details the owner receives. */
    change(next: Value, source: ActionSource, reason?: string): ChangeStatus {
      const current = options();
      if (current.disabled) return "disabled";
      if (Object.is(next, get())) return "accepted";

      const details = actionDetails(source);
      if (reason !== undefined) Object.defineProperty(details, "reason", { value: reason, enumerable: true });
      current.onValueChange?.(next, details);
      if (details.defaultPrevented) return "refused";
      if (current.value !== undefined) {
        return Object.is(next, get()) ? "accepted" : "requested";
      }
      snapshot.set(next);
      return "accepted";
    },
    begin(source: ActionSource) {
      const initial = get();
      let finished = false;
      return {
        commit() {
          if (finished) return;
          finished = true;
          const current = get();
          if (!options().disabled && !Object.is(initial, current)) {
            options().onValueCommit?.(current, actionDetails(source));
          }
        },
      };
    },
  };
}
