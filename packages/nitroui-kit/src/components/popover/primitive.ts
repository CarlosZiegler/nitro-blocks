import type { DialogAction, DialogState } from "../dialog/primitive";
import type { OverlayChangeReason } from "../../native/presentation/overlay-backdrop";
import { definePrimitive, type ActionSource, type ActionStatus, type ChangeStatus } from "../../core";

export type PopoverAction = DialogAction;
export type PopoverState = DialogState;
export type PopoverActions = {
  open(source?: ActionSource, reason?: OverlayChangeReason): ChangeStatus;
  close(source?: ActionSource, reason?: OverlayChangeReason): ChangeStatus;
  press(id: string, source?: ActionSource): ActionStatus;
};

export const popoverPrimitive = definePrimitive<PopoverState, PopoverActions>()({
  parts: ["trigger", "content", "title", "description", "action", "close"],
});
