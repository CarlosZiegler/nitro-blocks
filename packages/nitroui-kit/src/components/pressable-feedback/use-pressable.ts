import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { action, noArgs, useAgentControl, type AgentAction, type Confirmation } from "../../agent";
import type { ActionSource, Controller } from "../../core";
import { impact, type HapticStyle } from "../../native/actions/haptics";
import type { PressableRole } from "../../native/actions/pressable-host";
import {
  pressPressable,
  type PressableFeedbackActions,
  type PressableFeedbackState,
  type PressableHandler,
} from "./primitive";

export type PressableControl = {
  /** The accessible name of the whole content. */
  label: string;
  role?: PressableRole;
  disabled?: boolean;
  /** What the person feels when their touch presses the content. */
  haptic?: HapticStyle | "none";
  onPress?: PressableHandler;
  onLongPress?: PressableHandler;
  api?: Controller<PressableFeedbackActions>;
  agentId?: string;
  /** Asks the person before an agent presses, for a destructive or paying action. */
  confirm?: Confirmation;
};

/** One controller for touch, VoiceOver, the agent and the API. Touch callbacks are stable. */
export function usePressableControl({
  label,
  role = "button",
  disabled = false,
  haptic = "light",
  onPress,
  onLongPress,
  api,
  agentId,
  confirm,
}: PressableControl) {
  const state: PressableFeedbackState = { disabled };
  const current = useRef({ state, haptic, onPress, onLongPress });
  useLayoutEffect(() => {
    current.current = { state, haptic, onPress, onLongPress };
  });

  const runPress = useCallback((source: ActionSource, isTouch: boolean, long: boolean) => {
    const { state, haptic, onPress, onLongPress } = current.current;
    const status = pressPressable(state, source, long ? onLongPress : onPress);
    if (status === "accepted" && isTouch && haptic !== "none") {
      impact(long ? "medium" : haptic);
    }
    return status;
  }, []);
  const controller = useMemo<PressableFeedbackActions>(
    () => ({
      press: (source = "api") => runPress(source, false, false),
      longPress: (source = "api") => runPress(source, false, true),
    }),
    [runPress],
  );
  useLayoutEffect(() => api?.attach(controller), [api, controller]);

  const hasPress = onPress !== undefined;
  const hasLongPress = onLongPress !== undefined;
  const message = confirm?.message;
  const approveLabel = confirm?.approveLabel;
  const cancelLabel = confirm?.cancelLabel;
  const actions = useMemo(() => {
    const confirmation =
      message !== undefined && approveLabel !== undefined && cancelLabel !== undefined
        ? { message, approveLabel, cancelLabel }
        : undefined;
    const list: Record<string, AgentAction> = {};
    if (hasPress) {
      list.press = action(noArgs, (_, source) => controller.press(source), confirmation);
    }
    if (hasLongPress) {
      list.longPress = action(noArgs, (_, source) => controller.longPress(source), confirmation);
    }
    return list;
  }, [controller, hasPress, hasLongPress, message, approveLabel, cancelLabel]);

  useAgentControl(agentId, { component: "PressableFeedback", role, name: label, state, actions });

  const onNativePress = useCallback((isTouch: boolean) => {
    runPress("user", isTouch, false);
  }, [runPress]);
  const onNativeLongPress = useCallback((isTouch: boolean) => {
    runPress("user", isTouch, true);
  }, [runPress]);
  return {
    state,
    controller,
    onNativePress: hasPress ? onNativePress : undefined,
    onNativeLongPress: hasLongPress ? onNativeLongPress : undefined,
  };
}
