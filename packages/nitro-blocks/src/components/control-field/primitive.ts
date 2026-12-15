import { activate, definePrimitive, type ActionDetails, type ActionSource, type ChangeStatus } from "../../core";

export type ControlFieldState = { disabled: boolean; actionable: boolean };
export type ControlFieldActions = { press(source?: ActionSource): ChangeStatus };
type ControlAction = (source?: ActionSource) => ChangeStatus;

export type ControlFieldTarget = {
  readonly current?: { toggle: ControlAction } | { increment: ControlAction };
};
type PressOptions = { disabled?: boolean; onPress?: (details: ActionDetails) => void; controlApi?: ControlFieldTarget };

export const controlFieldPrimitive = definePrimitive<ControlFieldState, ControlFieldActions>()({
  parts: ["root", "leading", "label", "description", "control"],
});

export function pressControlField(
  options: PressOptions,
  source: ActionSource,
): ChangeStatus {
  if (options.disabled) return "disabled";
  if (options.onPress) return pressControlFieldHandler(options, source);
  const target = options.controlApi?.current;
  if (!target) return "unavailable";
  return "toggle" in target ? target.toggle(source) : target.increment(source);
}

/** Only an explicit row handler can settle as a row action. */
export function pressControlFieldHandler({ disabled, onPress }: PressOptions, source: ActionSource) {
  return activate(disabled ?? false, source, onPress);
}
