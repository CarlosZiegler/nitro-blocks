import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { action, noArgs, useAgentControl } from "../../agent";
import {
  type ActionSource,
  type ChangeStatus,
  type Controller,
  type ValueOptions,
} from "../../core";
import { useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import { selectionChanged } from "../../native/actions/haptics";
import {
  createTabsSelection,
  enabledTabKeys,
  isTabKey,
  neighborTab,
  resolveTabSelection,
  type TabItem,
  type TabsActions,
} from "./primitive";

export type TabsControl = Omit<ValueOptions<string>, "onValueCommit"> & {
  items: readonly TabItem[];
  /** The tab list's spoken and agent name. Defaults to the selected tab's label. */
  label?: string;
  api?: Controller<TabsActions>;
  agentId?: string;
};

/**
 * Selection for touch, VoiceOver, the agent and `api`. A controlled change reports `requested`
 * to the controller; agent actions wait for the owner's render and report the outcome.
 */
export function useTabsControl(control: TabsControl) {
  const latest = useRef(control);
  const [value] = useState(() => createTabsSelection(() => latest.current));
  useLayoutEffect(() => {
    latest.current = control;
  });
  useLayoutEffect(() => value.reconcile(), [value, control.items, control.value]);
  const settle = useSettleChange();

  const controller = useMemo<TabsActions>(() => {
    const apply = (key: string, source: ActionSource): ChangeStatus => {
      const current = latest.current;
      if (current.disabled) return "disabled";
      if (!enabledTabKeys(current.items).includes(key)) return "unavailable";
      const changed = key !== value.get();
      const status = value.change(key, source);
      // A tick under the finger, never for agent or program changes.
      if (changed && source === "user" && (status === "accepted" || status === "requested")) {
        selectionChanged();
      }
      return status;
    };
    const step = (delta: number, source: ActionSource) => {
      const target = neighborTab(value.get(), delta, enabledTabKeys(latest.current.items));
      return target === undefined ? "unavailable" : apply(target, source);
    };
    return {
      select: (key, source = "api") => apply(key, source),
      next: (source = "api") => step(1, source),
      previous: (source = "api") => step(-1, source),
    };
  }, [value]);
  useLayoutEffect(() => control.api?.attach(controller), [control.api, controller]);

  const settleSelect = useMemo(
    () => (key: string, source: "agent") => settle(controller.select(key, source), key, value.get),
    [controller, settle, value],
  );
  const actions = useMemo(() => {
    const stepAction = (delta: number) =>
      action(noArgs, (_, source) => {
        const target = neighborTab(value.get(), delta, enabledTabKeys(latest.current.items));
        const status = delta > 0 ? controller.next(source) : controller.previous(source);
        return settle(status, target, value.get);
      });
    return {
      select: action(isTabKey, (key, source) => settleSelect(key, source)),
      next: stepAction(1),
      previous: stepAction(-1),
    };
  }, [controller, settle, value, settleSelect]);

  // Getters keep the snapshot current between an uncontrolled change and the next render.
  useAgentControl(control.agentId, {
    component: "Tabs",
    role: "group",
    get name() {
      const selected = value.get();
      const current = latest.current;
      return current.label ?? current.items.find((item) => item.key === selected)?.label ?? selected;
    },
    get value() {
      return value.get();
    },
    get state() {
      return { disabled: latest.current.disabled ?? false };
    },
    get options() {
      return latest.current.items.map((item) => ({ key: item.key, name: item.label }));
    },
    actions,
  });

  const localValue = useValueSnapshot(value.snapshot);
  const selected = resolveTabSelection(control.items, control.value, localValue);
  return { selected, controller, settleSelect };
}
