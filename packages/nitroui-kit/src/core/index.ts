import { useCallback, useLayoutEffect, useRef } from "react";
import { actionDetails } from "./action-details";
import { createValueStore } from "./value-store";

export { useSettleChange, type SettleChange } from "./use-settle-change";

export type ActionSource = "user" | "agent" | "api";

export interface ActionDetails {
  readonly source: ActionSource;
  readonly defaultPrevented: boolean;
  preventDefault(): void;
}

export { actionDetails };

export type ActionStatus = "accepted" | "disabled" | "refused" | "unavailable";
export type ChangeStatus = ActionStatus | "requested";

export interface Controller<Actions extends object> {
  readonly current: Actions | undefined;
  attach(actions: Actions): () => void;
}

export function createController<Actions extends object>(): Controller<Actions> {
  let binding: { actions: Actions } | undefined;
  return {
    get current() {
      return binding?.actions;
    },
    attach(actions) {
      const ownedBinding = { actions };
      binding = ownedBinding;
      return () => {
        if (binding === ownedBinding) binding = undefined;
      };
    },
  };
}

export function definePrimitive<State, Actions extends object>() {
  return <const Parts extends readonly string[]>({ parts }: { parts: Parts }) => ({
    parts,
    createApi: createController<Actions>,
    instance: (state: State, actions: Actions) => ({ state, actions }),
  });
}

export interface ValueOptions<Value> {
  value?: Value;
  defaultValue?: Value;
  disabled?: boolean;
  onValueChange?: (value: Value, details: ActionDetails) => void;
  onValueCommit?: (value: Value, details: ActionDetails) => void;
}

/** Read committed options on each operation so a mounted controller never captures stale props. */
export function createValue<Value>(options: () => ValueOptions<Value>, fallback: Value) {
  const { get, change, begin } = createValueStore(options, fallback);
  return { get, change, begin };
}

export function activate(
  disabled: boolean,
  source: ActionSource,
  handler?: (details: ActionDetails) => void,
): ActionStatus {
  if (disabled) return "disabled";
  if (!handler) return "unavailable";
  const details = actionDetails(source);
  handler(details);
  return details.defaultPrevented ? "refused" : "accepted";
}

/**
 * A callback with a stable identity that always runs the latest props. Use it for handlers
 * passed to native hosts and memoized children so a parent render does not re-bind them.
 */
export function useStableCallback<Args extends unknown[], Result>(
  callback: (...args: Args) => Result,
): (...args: Args) => Result {
  const latest = useRef(callback);
  useLayoutEffect(() => {
    latest.current = callback;
  });
  return useCallback((...args: Args) => latest.current(...args), []);
}
