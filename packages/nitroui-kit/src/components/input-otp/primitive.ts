import { definePrimitive, type ActionSource } from "../../core";
import type { FieldState } from "../../native/editing/field-styles";
import type { TextActions, TextPolicy } from "../../native/editing/text-model";

export type InputOTPState = FieldState & { complete: boolean; filled: boolean; active: boolean };
export type InputOTPActions = Omit<TextActions, "submit">;

export const inputOTPPrimitive = definePrimitive<InputOTPState, InputOTPActions>()({
  parts: ["root", "slots", "slot", "digit", "caret", "editor"],
});

export function codeLength(length?: number) {
  return length !== undefined && Number.isSafeInteger(length) && length > 0 ? length : 6;
}

export function codePolicy(length: number): TextPolicy {
  const normalize = (value: string) => value.replace(/[^0-9]/g, "").slice(0, length);
  return {
    normalize,
    prepare(value: string, source: ActionSource) {
      if (source === "user") return normalize(value);
      return value.length <= length && /^[0-9]*$/.test(value) ? value : undefined;
    },
  };
}

export function activeCodeSlot(caret: number, length: number, focused: boolean) {
  return focused ? Math.max(0, Math.min(caret, length - 1)) : -1;
}
