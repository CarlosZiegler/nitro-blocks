import { definePrimitive, type ActionSource, type ActionStatus } from "../../core";

export type SelectItem = { key: string; label: string; disabled?: boolean };
export type SelectState = { open: boolean; disabled: boolean; value: string | null };
export type SelectActions = {
  open(source?: ActionSource): ActionStatus;
  close(source?: ActionSource): ActionStatus;
  select(key: string, source?: ActionSource): Promise<ActionStatus>;
};
export const selectPrimitive = definePrimitive<SelectState, SelectActions>()({
  parts: ["root", "label", "trigger", "value", "item", "hint"],
});

export function canSelect(state: SelectState, option: SelectItem | undefined): ActionStatus {
  if (state.disabled || option?.disabled) return "disabled";
  return state.open && option ? "accepted" : "unavailable";
}
