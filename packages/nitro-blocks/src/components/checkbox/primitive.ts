import { definePrimitive, type ActionSource, type ValueOptions } from "../../core";
import { createCheckable } from "../../native/selection/checkable";

export type CheckboxValue = boolean | "mixed";
export type CheckboxVariant = "binary" | "mixed";
export type CheckboxColor = "accent" | "success" | "danger";
export type CheckboxState = {
  disabled: boolean;
  checked: CheckboxValue;
  color: CheckboxColor;
};
export type CheckboxActions = ReturnType<typeof createCheckboxModel>["actions"];

export const checkboxPrimitive = definePrimitive<CheckboxState, CheckboxActions>()({
  parts: ["root", "control", "indicator", "label", "hint"],
});

export function createCheckboxModel(
  options: () => ValueOptions<CheckboxValue> & { variant?: CheckboxVariant },
  changed = () => {},
) {
  const model = createCheckable(options, (checked) => checked !== true, false, changed);
  return {
    ...model,
    actions: {
      ...model.actions,
      setChecked(checked: CheckboxValue, source?: ActionSource) {
        const { disabled, variant = "binary" } = options();
        if (disabled) return "disabled";
        if (variant === "binary" && checked === "mixed") return "refused";
        return model.actions.setChecked(checked, source);
      },
    },
  };
}
