import { definePrimitive } from "../../core";
import type { ButtonActions, ButtonState } from "../button/primitive";

/** The button state plus whether the label shows, so a resolver can draw the capsule. */
export type FloatingActionButtonState = ButtonState & { extended: boolean };
export type FloatingActionButtonActions = ButtonActions;

export const floatingActionButtonPrimitive = definePrimitive<
  FloatingActionButtonState,
  FloatingActionButtonActions
>()({ parts: ["root", "icon", "label", "busyIndicator"] });
