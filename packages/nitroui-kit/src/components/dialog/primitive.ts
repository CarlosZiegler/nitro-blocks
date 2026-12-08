import type { Confirmation } from "../../agent/registry";
import type { OverlayChangeReason } from "../../native/presentation/overlay-backdrop";
import type { NativePartStyle } from "../../parts";
import type { ThemeTokens } from "../../theme";
import {
  activate,
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
} from "../../core";

export type DialogState = { open: boolean; disabled: boolean };
export type DialogActions = {
  open(source?: ActionSource, reason?: OverlayChangeReason): ChangeStatus;
  cancel(source?: ActionSource, reason?: OverlayChangeReason): ChangeStatus;
  press(id: string, source?: ActionSource): ActionStatus;
};
export type DialogAction = {
  id: string;
  label: string;
  onPress(details: ActionDetails): void;
  disabled?: boolean;
  destructive?: boolean;
  confirm?: Confirmation;
};

export const dialogPrimitive = definePrimitive<DialogState, DialogActions>()({
  parts: ["trigger", "content", "title", "description", "action", "cancel"],
});

export function resolveDialogActionStyle(
  resolved: NativePartStyle,
  destructive: boolean | undefined,
  tokens: ThemeTokens,
): NativePartStyle {
  if (!destructive) return resolved;
  return { ...resolved, text: { ...resolved.text, color: tokens.colors.danger } };
}

export function pressDialogAction(
  state: DialogState,
  option: DialogAction | undefined,
  source: ActionSource,
) {
  if (!state.open) return "unavailable";
  return activate(state.disabled || !!option?.disabled, source, option?.onPress);
}
