import { useLayoutEffect, useMemo, useRef } from "react";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type ActionDetails, type ActionSource, type Controller } from "../../core";
import { impact } from "../../native/actions/haptics";
import { isText, useLineEditor, type LineEditorOptions } from "../../native/editing/use-line-field";
import { cancelSearch, type SearchFieldActions } from "./primitive";

export type SearchOptions = Omit<LineEditorOptions, "returnKey"> & {
  clearLabel: string;
  cancelLabel?: string;
  onCancel?: (details: ActionDetails) => void;
  api?: Controller<SearchFieldActions>;
  agentId?: string;
};

export function useSearchField(props: SearchOptions) {
  const editor = useLineEditor({
    ...props, autocapitalize: props.autocapitalize ?? "none", autocorrect: props.autocorrect ?? false, returnKey: "search",
  });
  const { actions, settle, state, value } = editor;
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const runCancel = useStableCallback((source: ActionSource) =>
    mounted.current ? cancelSearch(actions, props, source, settle,
      source === "user" ? () => impact("light") : undefined) : "unavailable");
  const controller = useMemo<SearchFieldActions>(() => ({
    ...actions,
    cancel(source = "api") {
      const result = runCancel(source);
      return typeof result === "string" ? result : "requested";
    },
  }), [actions, runCancel]);
  useLayoutEffect(() => props.api?.attach(controller), [props.api, controller]);
  const editing = useMemo(() => ({
    focus: action(noArgs, (_, source) => actions.focus(source)),
    setValue: action(isText, (next, source) => settle(actions.setValue(next, source), next)),
    clear: action(noArgs, (_, source) => settle(actions.clear(source), "")),
  }), [actions, settle]);
  const canSubmit = Boolean(props.onSubmit);
  const canCancel = Boolean(props.cancelLabel);
  const agentActions = useMemo(() => ({
    ...editing,
    ...(canSubmit && { submit: action(noArgs, (_, source) => actions.submit(source)) }),
    ...(canCancel && { cancel: action(noArgs, (_, source) => runCancel(source)) }),
  }), [editing, actions, runCancel, canSubmit, canCancel]);
  useAgentControl(props.agentId, {
    component: "SearchField", role: "search", name: props.label, value,
    text: props.error ?? props.hint, state: { disabled: state.disabled }, actions: agentActions,
  });

  const clearByTouch = useStableCallback(() => {
    const status = actions.clear("user");
    if (status === "accepted" || status === "requested") impact("light");
  });
  const cancelByTouch = useStableCallback(() => { void runCancel("user"); });
  return { ...editor, clearByTouch, cancelByTouch };
}
