import { definePrimitive } from "../../core";
import type { ButtonActions, ButtonState } from "../button/primitive";

export type IconButtonShape = "circle" | "rounded";
/** The button state plus the shape, so a `styles` resolver can draw either. */
export type IconButtonState = ButtonState & { shape: IconButtonShape };
export type IconButtonActions = ButtonActions;

export const iconButtonPrimitive = definePrimitive<IconButtonState, IconButtonActions>()({
  parts: ["root", "icon", "busyIndicator"],
});
