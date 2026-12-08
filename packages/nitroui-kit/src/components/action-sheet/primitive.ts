import type { Confirmation } from "../../agent/registry";
import type { OverlayChangeReason } from "../../native/presentation/overlay-backdrop";
import { activate, definePrimitive, type ActionDetails, type ActionSource, type ActionStatus, type ChangeStatus } from "../../core";

export type ActionSheetRole = "default" | "destructive" | "cancel";
export type ActionSheetAction = {
  id: string;
  label: string;
  role?: ActionSheetRole;
  disabled?: boolean;
  confirm?: Confirmation;
  onPress(details: ActionDetails): void;
};
export type ActionSheetState = { open: boolean; disabled: boolean };
export type ActionSheetActions = {
  open(source?: ActionSource, reason?: OverlayChangeReason): ChangeStatus;
  press(id: string, source?: ActionSource): ActionStatus;
  cancel(source?: ActionSource, reason?: OverlayChangeReason): ChangeStatus;
};

export const actionSheetPrimitive = definePrimitive<ActionSheetState, ActionSheetActions>()({
  parts: ["trigger", "content"],
});

export function cancelAction(actions: readonly ActionSheetAction[]) {
  return actions.find(({ role }) => role === "cancel");
}

export function pressActionSheetChoice(
  state: ActionSheetState,
  choice: ActionSheetAction | undefined,
  source: ActionSource,
) {
  if (!state.open) return "unavailable";
  return activate(state.disabled || !!choice?.disabled, source, choice?.onPress);
}
