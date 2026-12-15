import { useLayoutEffect, useMemo, useState } from "react";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback, type Controller } from "../../core";
import type { TextOptions } from "../../native/editing/text-model";
import { isText } from "../../native/editing/use-line-field";
import { useTextEditor } from "../../native/editing/use-text-editor";
import { activeCodeSlot, codeLength, codePolicy, type InputOTPActions } from "./primitive";

export type CodeOptions = Omit<TextOptions, "maxLength" | "onSubmit"> & {
  label: string;
  hint?: string;
  error?: string;
  invalid?: boolean;
  length?: number;
  onComplete?: (code: string) => void;
  api?: Controller<InputOTPActions>;
  agentId?: string;
};

export function useInputOTP(props: CodeOptions) {
  const length = codeLength(props.length);
  const policy = useMemo(() => codePolicy(length), [length]);
  const { model, value, bind, focused, setFocused, settle } = useTextEditor({
    ...props,
    onValueCommit(code, details) {
      props.onValueCommit?.(code, details);
      if (code.length === length) props.onComplete?.(code);
    },
  }, false, true, policy);
  const [caret, setCaret] = useState(0);
  const { focus, blur, setValue, clear } = model.actions;
  const controller = useMemo(() => ({ focus, blur, setValue, clear }), [focus, blur, setValue, clear]);
  useLayoutEffect(() => props.api?.attach(controller), [props.api, controller]);
  const agentActions = useMemo(() => ({
    focus: action(noArgs, (_, source) => focus(source)),
    setValue: action(isText, (next, source) => settle(setValue(next, source), next)),
    clear: action(noArgs, (_, source) => settle(clear(source), "")),
  }), [focus, setValue, clear, settle]);
  const disabled = props.disabled ?? false;
  // Code entry is writable through the agent. Its snapshot contains neither digits nor length progress.
  useAgentControl(props.agentId, {
    component: "InputOTP", role: "textbox", name: props.label, state: { disabled }, actions: agentActions,
  });
  const edit = useStableCallback((next: string) => { setValue(next, "user"); });
  const submit = useStableCallback(() => { blur("user"); });
  return {
    value, length, activeSlot: activeCodeSlot(Math.min(caret, value.length), length, focused),
    state: { disabled, focused, invalid: Boolean(props.error || props.invalid), complete: value.length === length,
      active: false, filled: false },
    bind, edit, submit, setFocused, setCaret,
  };
}
