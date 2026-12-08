import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { action, useAgentControl } from "../../agent";
import type { ActionDetails, ActionSource, ChangeStatus, Controller } from "../../core";
import { useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import {
  createToggleGroupStore,
  keysIdentity,
  selectionKeys,
  toggledKeys,
  type SelectionMode,
  type ToggleButtonGroupActions,
  type ToggleGroupOptions,
} from "./primitive";
import type { ToggleButtonSize, ToggleButtonVariant } from "./styles";

export type ToggleGroupControl = {
  /** Names the group for the agent, e.g. "Text style". */
  label: string;
  /** `single` keeps at most one item pressed. Defaults to `single`. */
  selectionMode?: SelectionMode;
  /** The pressed item keys (controlled). */
  value?: readonly string[];
  defaultValue?: readonly string[];
  onValueChange?: (value: readonly string[], details: ActionDetails) => void;
  /** Keeps one item pressed: pressing the last pressed item does nothing. */
  disallowEmptySelection?: boolean;
  disabled?: boolean;
  api?: Controller<ToggleButtonGroupActions>;
  agentId?: string;
};

type Item = { label: string; disabled: boolean };

export type ToggleGroupContextValue = {
  value: readonly string[];
  disabled: boolean;
  variant: ToggleButtonVariant;
  size: ToggleButtonSize;
  get(): readonly string[];
  toggle(key: string, source: ActionSource): ChangeStatus;
  register(key: string, item: Item): () => void;
};

export const ToggleGroupContext = createContext<ToggleGroupContextValue | undefined>(undefined);

export function useToggleGroupContext() {
  return useContext(ToggleGroupContext);
}

const isKey = (input: unknown): input is string => typeof input === "string";
const isKeys = (input: unknown): input is readonly string[] =>
  Array.isArray(input) && input.every((key) => typeof key === "string");

/** The group's value, item registry, controller and agent entry. */
export function useToggleGroup(
  { label, selectionMode = "single", disabled = false, api, agentId, ...value }: ToggleGroupControl,
  variant: ToggleButtonVariant,
  size: ToggleButtonSize,
): ToggleGroupContextValue {
  const options = useRef<ToggleGroupOptions>({ selectionMode, disabled, ...value });
  useLayoutEffect(() => {
    options.current = { selectionMode, disabled, ...value };
  });
  const items = useRef(new Map<string, Item>());
  const [registry] = useState(() => ({
    has: (key: string) => items.current.has(key),
    isDisabled: (key: string) => items.current.get(key)?.disabled ?? false,
    // Stable, so items register once and not again on every value change.
    register(key: string, item: Item) {
      items.current.set(key, item);
      return () => {
        if (items.current.get(key) === item) items.current.delete(key);
      };
    },
  }));
  const [model] = useState(() => createToggleGroupStore(() => options.current, registry));
  useLayoutEffect(() => api?.attach(model.actions), [api, model]);

  const settle = useSettleChange();
  const actions = useMemo(() => {
    const read = () => keysIdentity(model.get());
    return {
      toggle: action(isKey, (key, source) => {
        const next = toggledKeys(model.get(), key, options.current.selectionMode, false);
        return settle(model.actions.toggle(key, source), keysIdentity(next), read);
      }),
      select: action(isKeys, (keys, source) =>
        settle(model.actions.select(keys, source), keysIdentity([...new Set(keys)]), read),
      ),
    };
  }, [model, settle]);

  const localValue = useValueSnapshot(model.snapshot);
  const current = useMemo(
    () => selectionKeys(value.value ?? localValue, selectionMode),
    [value.value, localValue, selectionMode],
  );
  useAgentControl(agentId, {
    component: "ToggleButtonGroup",
    role: "group",
    name: label,
    value: current.join(", "),
    state: { disabled },
    get options() {
      return [...items.current].map(([key, item]) => ({ key, name: item.label }));
    },
    actions,
  });

  return useMemo(
    () => ({
      value: current,
      disabled,
      variant,
      size,
      get: model.get,
      toggle: (key: string, source: ActionSource) => model.actions.toggle(key, source),
      register: registry.register,
    }),
    [current, disabled, variant, size, model, registry],
  );
}
