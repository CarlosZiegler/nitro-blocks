import { action, noArgs, useAgentControl } from "../../agent";
import { useChoiceAction } from "../../agent/choice-action";
import type { DialogInstance } from "./dialog-context";

export function TriggerAgent({ instance, read }: { instance: DialogInstance; read(): boolean }) {
  const { props, api, context, settleChange } = instance;
  useAgentControl(props.agentId, {
    component: "Dialog",
    role: "button",
    name: props.label,
    state: { disabled: context.state.disabled },
    actions: { open: action(noArgs, (_, source) => settleChange(api.open(source), true, read)) },
  });
  return null;
}

export function DialogAgent({ instance, read }: { instance: DialogInstance; read(): boolean }) {
  const { props, api, context, settleChange } = instance;
  const choices = props.actions;
  const press = useChoiceAction(choices, api.press);
  useAgentControl(props.agentId, {
    component: "Dialog",
    role: "dialog",
    name: props.title,
    text: props.description,
    state: { disabled: context.state.disabled },
    options: choices?.map(({ id, label }) => ({ key: id, name: label })),
    actions: {
      cancel: action(noArgs, (_, source) => settleChange(api.cancel(source), false, read)),
      press,
    },
  });
  return null;
}
