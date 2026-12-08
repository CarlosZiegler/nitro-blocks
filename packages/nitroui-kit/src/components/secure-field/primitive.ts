import { definePrimitive, type ActionSource, type ActionStatus } from "../../core";

export type SecureFieldState = { disabled: boolean; invalid: boolean; focused: boolean };
/** A secret is typed by the person or filled by the OS. Outside code can only move focus. */
export type SecureFieldActions = {
  focus(source?: ActionSource): ActionStatus;
  blur(source?: ActionSource): ActionStatus;
};

export const secureFieldPrimitive = definePrimitive<SecureFieldState, SecureFieldActions>()({
  parts: ["root", "label", "editor", "hint", "error"],
});
