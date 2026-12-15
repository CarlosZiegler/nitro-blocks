import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { action, useAgentControl } from "../../agent";
import {
  type ActionSource,
  type ActionStatus,
  type ChangeStatus,
  type Controller,
  type ValueOptions,
} from "../../core";
import { createValueStore, useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import { selectionChanged } from "../../native/actions/haptics";
import {
  collapseAccordionKey,
  emptyAccordionValue,
  expandAccordionKey,
  isAccordionKey,
  normalizeAccordionValue,
  sameAccordionValue,
  toggleAccordionKey,
  type AccordionActions,
  type AccordionSelectionMode,
  type AccordionValue,
} from "./primitive";

export type AccordionControl = Omit<ValueOptions<AccordionValue>, "onValueCommit"> & {
  /** Defaults to `single`. */
  selectionMode?: AccordionSelectionMode;
  /** The group's agent name. */
  label?: string;
  api?: Controller<AccordionActions>;
  agentId?: string;
};

/** The controller's actions as the agent runs them: settled after the owner's render. */
export type AccordionAgentActions = Record<
  keyof AccordionActions,
  (key: string, source: "agent") => Promise<ActionStatus>
>;

/** What each trigger tells the root, so the controller and the agent know the items. */
export type AccordionEntry = { name: string; disabled: boolean };

/**
 * Expansion for touch, VoiceOver, the agent and `api`. A controlled change reports `requested`;
 * agent actions wait for the owner's render and report whether the item ended up as asked.
 */
export function useAccordionControl(control: AccordionControl) {
  const latest = useRef(control);
  const [value] = useState(() => createValueStore(() => latest.current, emptyAccordionValue));
  const [entries] = useState(() => new Map<string, AccordionEntry>());
  useLayoutEffect(() => {
    latest.current = control;
  });
  const settle = useSettleChange();

  const controller = useMemo<AccordionActions>(() => {
    type Next = (mode: AccordionSelectionMode, current: AccordionValue) => AccordionValue;
    const apply = (key: string, source: ActionSource, next: Next): ChangeStatus => {
      const current = latest.current;
      if (current.disabled) return "disabled";
      const entry = entries.get(key);
      if (!entry) return "unavailable";
      if (entry.disabled) return "disabled";
      const mode = current.selectionMode ?? "single";
      const before = normalizeAccordionValue(mode, value.get());
      const after = next(mode, before);
      if (sameAccordionValue(before, after)) return "accepted";
      const status = value.change(after, source);
      if (source === "user" && (status === "accepted" || status === "requested")) selectionChanged();
      return status;
    };
    return {
      expand: (key, source = "api") => apply(key, source, (mode, current) => expandAccordionKey(mode, current, key)),
      collapse: (key, source = "api") => apply(key, source, (_, current) => collapseAccordionKey(current, key)),
      toggle: (key, source = "api") => apply(key, source, (mode, current) => toggleAccordionKey(mode, current, key)),
    };
  }, [value, entries]);
  useLayoutEffect(() => control.api?.attach(controller), [control.api, controller]);

  // What is rendered: `single` mode shows only the first key of a longer value.
  const expandedKeys = useMemo(
    () => () => normalizeAccordionValue(latest.current.selectionMode ?? "single", value.get()),
    [value],
  );
  // Agent changes wait for a controlled owner's render and report whether the item ended up as asked.
  const settled = useMemo<AccordionAgentActions>(() => {
    const isExpanded = (key: string) => () => expandedKeys().includes(key);
    return {
      expand: (key, source) => settle(controller.expand(key, source), true, isExpanded(key)),
      collapse: (key, source) => settle(controller.collapse(key, source), false, isExpanded(key)),
      toggle: (key, source) => {
        const wanted = !expandedKeys().includes(key);
        return settle(controller.toggle(key, source), wanted, isExpanded(key));
      },
    };
  }, [controller, settle, expandedKeys]);
  const actions = useMemo(
    () => ({
      expand: action(isAccordionKey, settled.expand),
      collapse: action(isAccordionKey, settled.collapse),
      toggle: action(isAccordionKey, settled.toggle),
    }),
    [settled],
  );

  // Getters keep the snapshot current between an uncontrolled change and the next render.
  useAgentControl(control.agentId, {
    component: "Accordion",
    role: "group",
    get name() {
      return latest.current.label ?? [...entries.values()].map((entry) => entry.name).join(", ");
    },
    get value() {
      return expandedKeys().join(", ");
    },
    get state() {
      return { disabled: latest.current.disabled ?? false };
    },
    get options() {
      return [...entries].map(([key, entry]) => ({ key, name: entry.name }));
    },
    actions,
  });

  const localValue = useValueSnapshot(value.snapshot);
  const expanded = normalizeAccordionValue(control.selectionMode ?? "single", control.value ?? localValue);
  return { expanded, controller, settled, entries };
}
