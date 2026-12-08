import { useContext, useLayoutEffect, useMemo } from "react";
import { action, noArgs, useAgentControl } from "../../agent";
import { useStableCallback } from "../../core";
import { ItemContext, type AccordionInstance, type AccordionItemInstance } from "./context";

export function useAccordionItem(): AccordionItemInstance {
  const item = useContext(ItemContext);
  if (!item) throw new Error("Accordion parts must be inside <Accordion.Item>.");
  return item;
}

/**
 * Registers one trigger with the root and the agent. Touch, VoiceOver and the agent all toggle
 * through the root's controller. Returns the stable activation handler.
 */
export function useAccordionTrigger(instance: AccordionInstance, item: AccordionItemInstance, name: string) {
  const { entries } = instance;
  const { key, disabled, expanded } = item;
  useLayoutEffect(() => {
    const entry = { name, disabled };
    entries.set(key, entry);
    return () => {
      if (entries.get(key) === entry) entries.delete(key);
    };
  }, [entries, key, name, disabled]);

  const { agent } = instance;
  const actions = useMemo(
    () => ({
      toggle: action(noArgs, (_, source) => agent.toggle(key, source)),
      expand: action(noArgs, (_, source) => agent.expand(key, source)),
      collapse: action(noArgs, (_, source) => agent.collapse(key, source)),
    }),
    [agent, key],
  );
  useAgentControl(key, {
    component: "AccordionItem",
    role: "button",
    name,
    value: expanded ? "expanded" : "collapsed",
    state: { disabled },
    actions: disabled ? undefined : actions,
  });

  return useStableCallback(() => {
    instance.toggle(key, "user");
  });
}
