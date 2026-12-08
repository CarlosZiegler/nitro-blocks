import { definePrimitive } from "../../core";
import type { TextActions } from "../../native/editing/text-model";

export type TextFieldState = {
  disabled: boolean;
  invalid: boolean;
  focused: boolean;
  empty: boolean;
};
export type TextFieldActions = TextActions;

export const textFieldPrimitive = definePrimitive<TextFieldState, TextFieldActions>()({
  parts: ["root", "label", "editor", "hint", "error", "clear"],
});

/** Visible copy falls back to the root prop before the editor's spoken text has settled. */
export function textFieldPartText(rootText: string | undefined, children: string | undefined) {
  return children ?? rootText;
}
