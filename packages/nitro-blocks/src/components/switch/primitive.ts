import { definePrimitive, type ValueOptions } from "../../core";
import { createCheckable } from "../../native/selection/checkable";

export type SwitchValue = boolean;
export type SwitchColor = "accent" | "success" | "danger";
export type SwitchState = { disabled: boolean; checked: SwitchValue; color: SwitchColor };
export type SwitchActions = ReturnType<typeof createSwitchModel>["actions"];

export const switchPrimitive = definePrimitive<SwitchState, SwitchActions>()({
  parts: ["root", "label", "control", "hint"],
});

export function createSwitchModel(options: () => ValueOptions<SwitchValue>, changed = () => {}) {
  return createCheckable(options, (checked) => checked !== true, false, changed);
}
