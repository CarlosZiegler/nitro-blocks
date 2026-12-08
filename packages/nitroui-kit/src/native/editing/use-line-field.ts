import { useLayoutEffect, useMemo } from "react";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type Controller } from "../../core";
import { useShallowStable } from "../../parts";
import { nativeLineOptions, type LineEditorOptions } from "./line-editor-options";
import type { TextActions } from "./text-model";
import { useTextEditor } from "./use-text-editor";

export type { LineEditorOptions } from "./line-editor-options";

export type LineFieldOptions = LineEditorOptions & {
  api?: Controller<TextActions>;
  agentId?: string;
};

export function useLineEditor(props: LineEditorOptions) {
  const { model, bind, settle, value, focused, setFocused } = useTextEditor(props, false);
  const state = {
    disabled: props.disabled ?? false,
    invalid: Boolean(props.error || props.invalid),
    focused,
    empty: value === "",
  };
  const submit = useStableCallback(() => {
    const result = model.actions.submit("user");
    if (result === "unavailable") model.actions.blur("user");
  });
  const edit = useStableCallback((next: string) => { model.actions.setValue(next, "user"); });
  const options = useShallowStable(nativeLineOptions(props));
  return { actions: model.actions, state, options, bind, settle, value, setFocused, submit, edit };
}

export type LineEditor = ReturnType<typeof useLineEditor>;

export function isText(input: unknown): input is string {
  return typeof input === "string";
}

export function useLineField(component: string, props: LineFieldOptions) {
  const editor = useLineEditor(props);
  const { actions, settle, state, value } = editor;
  useLayoutEffect(() => props.api?.attach(actions), [props.api, actions]);
  const editing = useMemo(() => ({
    focus: action(noArgs, (_, source) => actions.focus(source)),
    setValue: action(isText, (next, source) => settle(actions.setValue(next, source), next)),
    clear: action(noArgs, (_, source) => settle(actions.clear(source), "")),
  }), [actions, settle]);
  const submitting = useMemo(() => ({
    ...editing, submit: action(noArgs, (_, source) => actions.submit(source)),
  }), [editing, actions]);
  useAgentControl(props.agentId, {
    component, role: "textbox", name: props.label, value, text: props.error ?? props.hint,
    state: { disabled: state.disabled }, actions: props.onSubmit ? submitting : editing,
  });
  return editor;
}
