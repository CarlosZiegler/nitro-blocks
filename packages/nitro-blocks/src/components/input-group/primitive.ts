import { definePrimitive } from "../../core";
import type { LineState } from "../../native/editing/field-styles";
import type { TextActions } from "../../native/editing/text-model";

export type InputGroupState = LineState;
export type InputGroupActions = TextActions;

export const inputGroupPrimitive = definePrimitive<InputGroupState, InputGroupActions>()({
  parts: ["root", "prefix", "input", "suffix"],
});
