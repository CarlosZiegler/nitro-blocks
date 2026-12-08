import { definePrimitive } from "../../core";
import type { ButtonActions } from "../button/primitive";
import type { IconButtonState } from "../icon-button/primitive";

export type CloseButtonState = IconButtonState;
export type CloseButtonActions = ButtonActions;

/** A preset of IconButton: the same parts, press gate and controller. */
export const closeButtonPrimitive = definePrimitive<CloseButtonState, CloseButtonActions>()({
  parts: ["root", "icon", "busyIndicator"],
});
