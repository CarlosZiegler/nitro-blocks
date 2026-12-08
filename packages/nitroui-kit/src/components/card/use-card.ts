import { useLayoutEffect, useMemo, useRef } from "react";
import { action, noArgs, useAgentControl, type Confirmation } from "../../agent";
import { useStableCallback, type ActionDetails, type Controller } from "../../core";
import { impact, type HapticStyle } from "../../native/actions/haptics";
import { pressCard, type CardActions } from "./primitive";

export type CardPressControl = {
  /** The accessible name of the whole card, read as one button. */
  label: string;
  onPress(details: ActionDetails): void;
  hint?: string;
  disabled?: boolean;
  /** What the person feels when their touch opens the card. Defaults to `light`. */
  haptic?: HapticStyle | "none";
  api?: Controller<CardActions>;
  agentId?: string;
  confirm?: Confirmation;
};

/** One press path for touch, VoiceOver, the agent and the controller. Returns the touch handler. */
export function useCardPress(control: CardPressControl) {
  const latest = useRef(control);
  useLayoutEffect(() => {
    latest.current = control;
  });
  const controller = useMemo<CardActions>(
    () => ({
      press: (source = "api") => {
        const { disabled = false, onPress } = latest.current;
        return pressCard({ pressable: true, disabled }, source, onPress);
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
  useAgentControl(agentId, {
    component: "Card",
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
