import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { action, noArgs, useAgentControl } from "../../agent";
import type { ActionDetails, Controller } from "../../core";
import { useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import { selectionChanged } from "../../native/actions/haptics";
import {
  createToggleItemController,
  createToggleStore,
  notifyToggleSelection,
  type ToggleButtonActions,
  type ToggleOptions,
} from "./primitive";
import { useToggleGroupContext } from "./use-toggle-group";

export type ToggleButtonControl = {
  /** The accessible name. With `iconOnly` it is the only name the control has. */
  label: string;
  /** The item key inside `ToggleButton.Group`. The group owns the pressed state there. */
  value?: string;
  /** Pressed state (controlled). Ignored inside a group. */
  pressed?: boolean;
  defaultPressed?: boolean;
  onPressedChange?: (pressed: boolean, details: ActionDetails) => void;
  disabled?: boolean;
  api?: Controller<ToggleButtonActions>;
  agentId?: string;
};

const isPressed = (input: unknown): input is boolean => typeof input === "boolean";

/** A standalone toggle or a group item, behind one controller for touch, the agent and the API. */
export function useToggleButton({
  label,
  value: key,
  pressed,
  defaultPressed,
  onPressedChange,
  disabled = false,
  api,
  agentId,
}: ToggleButtonControl) {
  const group = useToggleGroupContext();
  const member = group !== undefined && key !== undefined ? group : undefined;
  const options = useRef<ToggleOptions>({ pressed, defaultPressed, disabled, onPressedChange });
  const [model] = useState(() => createToggleStore(() => options.current));
  const current = useRef({ member, key, disabled });
  useLayoutEffect(() => {
    options.current = { pressed, defaultPressed, disabled, onPressedChange };
    current.current = { member, key, disabled };
  });

  const register = member?.register;
  useLayoutEffect(() => {
    if (register && key !== undefined) return register(key, { label, disabled });
  }, [register, key, label, disabled]);

  const { controller, read } = useMemo(() => createToggleItemController(model, () => current.current), [model]);
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  const settle = useSettleChange();
  const actions = useMemo(
    () => ({
      toggle: action(noArgs, (_, source) => {
        const next = !read();
        return settle(controller.setPressed(next, source), next, read);
      }),
      setPressed: action(isPressed, (next, source) =>
        settle(controller.setPressed(next, source), next, read),
      ),
    }),
    [controller, read, settle],
  );

  const localValue = useValueSnapshot(model.snapshot);
  const isOn = member && key !== undefined ? member.value.includes(key) : (pressed ?? localValue);
  const isDisabled = disabled || (member?.disabled ?? false);
  useAgentControl(agentId ?? key, {
    component: "ToggleButton",
    role: "button",
    name: label,
    state: { disabled: isDisabled, selected: isOn },
    actions,
  });

  const onNativePress = useCallback((isTouch: boolean) => {
    const before = read();
    const status = controller.toggle("user");
    if (isTouch) void notifyToggleSelection(before, status, read, settle, selectionChanged);
  }, [controller, read, settle]);

  return { pressed: isOn, disabled: isDisabled, controller, onNativePress, group: member ?? group };
}
