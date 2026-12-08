import { definePrimitive } from "../../core";
import { createSingleSelection } from "../../native/selection/single-selection";

export type SegmentedControlState = {
  disabled: boolean;
  value: string | undefined;
  glass: boolean;
};
export type SegmentedControlActions = ReturnType<typeof createSingleSelection>["actions"];

export const segmentedControlPrimitive = definePrimitive<
  SegmentedControlState,
  SegmentedControlActions
>()({
  parts: ["root", "segment", "label", "icon"],
});
