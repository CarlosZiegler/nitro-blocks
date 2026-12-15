import { definePrimitive } from "../../core";
import type { LineState } from "../../native/editing/field-styles";
import type { TextActions } from "../../native/editing/text-model";

export type InputState = LineState;
export type InputActions = TextActions;

export const inputPrimitive = definePrimitive<InputState, InputActions>()({
  parts: ["root", "editor"],
});
