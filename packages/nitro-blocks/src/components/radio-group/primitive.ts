import { definePrimitive } from "../../core";
import { createSingleSelection } from "../../native/selection/single-selection";

export type RadioGroupState = { disabled: boolean; value: string | undefined };
export type RadioGroupActions = ReturnType<typeof createSingleSelection>["actions"];

export const radioGroupPrimitive = definePrimitive<RadioGroupState, RadioGroupActions>()({
  parts: ["root", "label", "item", "indicator", "itemLabel", "hint"],
});
