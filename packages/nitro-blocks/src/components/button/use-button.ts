import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useAgentControl, type Confirmation } from "../../agent";
import type { ActionSource, Controller } from "../../core";
import { impact, type HapticStyle } from "../../native/actions/haptics";
import {
  buttonAgentActions,
  createPressGate,
  type ButtonActions,
  type ButtonState,
  type PressHandler,
} from "./primitive";

export type ButtonControl = {
  /** The accessible name. It stays the same while the control is disabled or busy. */
  label: string;
  disabled?: boolean;
  /** Shows the pending state. An `onPress` that returns a promise sets it by itself. */
  busy?: boolean;
  /** What the person feels when their touch activates the control. */
  haptic?: HapticStyle | "none";
  api?: Controller<ButtonActions>;
  agentId?: string;
  confirm?: Confirmation;
  onPress: PressHandler;
};

/**
 * Activation shared by every button-like family: one controller for touch, the agent and the API.
 * `onNativePress` has a stable identity, ready for the native host's `onPress`.
 */
export function useButtonControl(
  component: string,
  {
    label,
    disabled = false,
    busy = false,
    haptic = "light",
    api,
    agentId,
    confirm,
    onPress,
  }: ButtonControl,
  variant?: string,
) {
  const [pending, setPending] = useState(false);
  const mounted = useRef(true);
  const [gate] = useState(() =>
    createPressGate((next) => {
      if (mounted.current) setPending(next);
    }),
  );
  const state: ButtonState = { disabled, busy: busy || pending };
  const current = useRef({ state, haptic, onPress });
  useLayoutEffect(() => {
    current.current = { state, haptic, onPress };
  });
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const runPress = useCallback(
    (source: ActionSource, isTouch: boolean) => {
      const { state, haptic, onPress } = current.current;
      const status = gate.press(state, source, onPress);
      if (status === "accepted" && isTouch && haptic !== "none") impact(haptic);
      return status;
    },
    [gate],
  );
  const controller = useMemo<ButtonActions>(
    () => ({ press: (source = "api") => runPress(source, false) }),
    [runPress],
  );
  useLayoutEffect(() => api?.attach(controller), [api, controller]);
  const message = confirm?.message;
  const approveLabel = confirm?.approveLabel;
  const cancelLabel = confirm?.cancelLabel;
  const actions = useMemo(
    () =>
      buttonAgentActions(
        variant,
        controller,
        message !== undefined && approveLabel !== undefined && cancelLabel !== undefined
          ? { message, approveLabel, cancelLabel }
          : undefined,
      ),
    [variant, controller, message, approveLabel, cancelLabel],
  );

  useAgentControl(agentId, {
    component,
    role: "button",
    name: label,
    state,
    actions,
  });

  const onNativePress = useCallback((isTouch: boolean) => {
    runPress("user", isTouch);
  }, [runPress]);
  return { state, controller, onNativePress };
}
