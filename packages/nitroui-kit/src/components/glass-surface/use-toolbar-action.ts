import { useLayoutEffect, useMemo, useRef } from "react";
import { action, noArgs, useAgentControl, type Confirmation } from "../../agent";
import { useStableCallback, type ActionDetails, type Controller } from "../../core";
import { impact, type HapticStyle } from "../../native/actions/haptics";
import { pressToolbarAction, type ToolbarActionActions } from "./primitive";

export type ToolbarActionControl = {
  /** The spoken and agent name. Icon-only actions show nothing else, so it is required. */
  label: string;
  onPress(details: ActionDetails): void;
  disabled?: boolean;
  /** Defaults to `light`. */
  haptic?: HapticStyle | "none";
  api?: Controller<ToolbarActionActions>;
  agentId?: string;
  confirm?: Confirmation;
};

/** Press path shared by touch, VoiceOver, the agent and `api`. Returns the touch handler. */
export function useToolbarAction(control: ToolbarActionControl) {
  const latest = useRef(control);
  useLayoutEffect(() => {
    latest.current = control;
  });
  const controller = useMemo<ToolbarActionActions>(
    () => ({
      press: (source = "api") => {
        const { disabled = false, onPress } = latest.current;
        return pressToolbarAction(disabled, source, onPress);
      },
    }),
    [],
  );
  const { api, agentId, label, disabled = false, confirm } = control;
  useLayoutEffect(() => api?.attach(controller), [api, controller]);
  const message = confirm?.message;
  const approveLabel = confirm?.approveLabel;
  const cancelLabel = confirm?.cancelLabel;
  const press = useMemo(
    () =>
      action(
        noArgs,
        (_, source) => controller.press(source),
        message !== undefined && approveLabel !== undefined && cancelLabel !== undefined
          ? { message, approveLabel, cancelLabel }
          : undefined,
      ),
    [controller, message, approveLabel, cancelLabel],
  );
  useAgentControl(agentId ?? label, {
    component: "ToolbarAction",
    role: "button",
    name: label,
    state: { disabled },
    actions: { press },
  });
  // Only a touch is felt: VoiceOver/TalkBack activation, the agent and `api` keep the device still.
  return useStableCallback((fromTouch: boolean) => {
    const { haptic = "light" } = latest.current;
    if (controller.press("user") === "accepted" && fromTouch && haptic !== "none") impact(haptic);
  });
}
