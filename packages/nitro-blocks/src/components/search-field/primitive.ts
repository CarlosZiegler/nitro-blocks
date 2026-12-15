import { activate, definePrimitive, type ActionDetails, type ActionSource, type ActionStatus } from "../../core";
import type { LineState } from "../../native/editing/field-styles";
import type { TextActions } from "../../native/editing/text-model";

export type SearchFieldState = LineState;
export type SearchFieldActions = TextActions & {
  cancel(source?: ActionSource): ReturnType<TextActions["clear"]>;
};

export const searchFieldPrimitive = definePrimitive<SearchFieldState, SearchFieldActions>()({
  parts: ["root", "surface", "icon", "input", "clear", "cancel"],
});

export function cancelSearch(
  actions: Pick<TextActions, "clear" | "blur">,
  options: { disabled?: boolean; onCancel?: (details: ActionDetails) => void },
  source: ActionSource,
  settleClear: (status: "requested", expected: string) => ActionStatus | Promise<ActionStatus>,
  onAccepted?: () => void,
): ActionStatus | Promise<ActionStatus> {
  const gate = activate(options.disabled ?? false, source, options.onCancel ?? (() => {}));
  if (gate !== "accepted") return gate;
  const finish = (status: ActionStatus) => {
    if (status === "accepted") {
      actions.blur(source);
      onAccepted?.();
    }
    return status;
  };
  const cleared = actions.clear(source);
  return cleared === "requested"
    ? Promise.resolve(settleClear(cleared, "")).then(finish)
    : finish(cleared);
}
