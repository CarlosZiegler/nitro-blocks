import { definePrimitive, type ActionSource, type ChangeStatus } from "../../core";
import { isKeypadKey, type KeypadKey } from "../keypad/primitive";
import { isMinorAmount, type AmountDraft } from "./money";

export type AmountFieldActions = {
  press(key: KeypadKey, source?: ActionSource): ChangeStatus;
  setValue(value: number, source?: ActionSource): ChangeStatus;
};
export type AmountFieldState = { value: number; overLimit: boolean; disabled: boolean };
export const amountFieldPrimitive = definePrimitive<AmountFieldState, AmountFieldActions>()({
  parts: ["root", "amount", "error", "presets", "preset", "keypad"],
});

export function amountEditMaximum(precision: number, max?: number, maxDigits?: number): number {
  const ceiling = isMinorAmount(max) && max >= 0 ? max : Number.MAX_SAFE_INTEGER;
  if (!Number.isInteger(maxDigits) || maxDigits === undefined || maxDigits < 1) return ceiling;
  const digits = Math.min(16, maxDigits + precision);
  return Math.min(ceiling, 10 ** digits - 1);
}

export function editAmount(draft: AmountDraft, key: KeypadKey, precision: number) {
  const { whole, fraction, decimal } = draft;
  let next: AmountDraft;
  if (!isKeypadKey(key) || key === "biometric") return undefined;
  if (key === "decimal") {
    if (precision === 0 || decimal) return undefined;
    next = { ...draft, decimal: true };
  } else if (key === "backspace") {
    next =
      fraction.length > 0
        ? { ...draft, fraction: fraction.slice(0, -1) }
        : decimal
          ? { ...draft, decimal: false }
          : { ...draft, whole: whole.slice(0, -1) || "0" };
  } else if (decimal) {
    if (fraction.length >= precision) return undefined;
    next = { ...draft, fraction: fraction + key };
  } else {
    next = { ...draft, whole: whole === "0" ? String(key) : whole + key };
  }
  const value = Number(next.whole + next.fraction.padEnd(precision, "0"));
  return isMinorAmount(value) ? { draft: next, value } : undefined;
}
