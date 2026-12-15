import {
  definePrimitive,
  type ActionDetails,
  type ActionSource,
  type ActionStatus,
} from "../../core";

export type KeypadDigit = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type KeypadKey = KeypadDigit | "decimal" | "backspace" | "biometric";
export type KeypadDetails = ActionDetails & {
  readonly reason: "press" | "repeat";
  readonly fromTouch: boolean;
};
export type KeypadActions = { press(key: KeypadKey, source?: ActionSource): ActionStatus };
export type KeypadState = { disabled: boolean; decimal: boolean; biometric: boolean };

export const keypadPrimitive = definePrimitive<KeypadState, KeypadActions>()({
  parts: ["root", "key", "backspace", "decimal", "biometric"],
});

export function isKeypadKey(key: unknown): key is KeypadKey {
  return (
    key === "decimal" ||
    key === "backspace" ||
    key === "biometric" ||
    (typeof key === "number" && Number.isInteger(key) && key >= 0 && key <= 9)
  );
}
