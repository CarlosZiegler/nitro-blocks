import { useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { action, noArgs, useAgentControl, type AgentAction } from "../../agent";
import type { ChangeStatus, Controller } from "../../core";
import { useValueSnapshot } from "../../core/value-store";
import { useSettleChange } from "../../core/use-settle-change";
import type { AccessibilityAction } from "../../native/semantics/NativeSemanticsView.nitro";
import { announce } from "../../native/semantics/service";
import {
  createReorder,
  isMoveKey,
  isMovePair,
  reorderNeighbors,
  resolveOrder,
  type ReorderableItem,
  type ReorderableListActions,
  type ReorderModel,
  type ReorderOptions,
  type ReorderTarget,
} from "./primitive";

/**
 * The words VoiceOver and TalkBack use for the move actions and the announcement after a move.
 * They come from the app's string catalog: the kit ships no English defaults.
 */
export type ReorderLabels = {
  /** One place earlier: "Move up" in a list, "Move left" or "Move back" in a grid. */
  movePrevious: string;
  /** One place later: "Move down" in a list. */
  moveNext: string;
  /** "Move to top" in a list. */
  moveToStart: string;
  /** "Move to bottom" in a list. */
  moveToEnd: string;
  /** Announced once after a person moves an item, e.g. "Savings, position 2 of 5". */
  position(label: string, position: number, total: number): string;
};

export type ReorderControl<Item extends ReorderableItem> = Omit<ReorderOptions, "items"> & {
  items: readonly Item[];
  /** The collection's spoken and agent name. */
  label: string;
  labels: ReorderLabels;
  api?: Controller<ReorderableListActions>;
  agentId?: string;
};

/**
 * Order, drag session, controller, agent registration and assistive actions for a reorderable
 * collection. Every path ends in the model's `move`, so a drag, a VoiceOver action, `api` and the
 * agent produce the same request and commit events.
 */
export function useReorderControl<Item extends ReorderableItem>(
  control: ReorderControl<Item>,
  agent: {
    component: string;
    role: string;
    /** More agent actions, e.g. a grid's edit mode. */
    actions?: Readonly<Record<string, AgentAction>>;
  },
) {
  const latest = useRef(control);
  useLayoutEffect(() => {
    latest.current = control;
  });
  // A controlled request renders this component once, so the owner's answer settles in that commit.
  const [, requestRender] = useReducer((revision: number) => revision + 1, 0);
  const [model] = useState<ReorderModel>(() =>
    createReorder(() => {
      const current = latest.current;
      return {
        ...current,
        onReorderCommit(move, outcome) {
          current.onReorderCommit?.(move, outcome);
          // One announcement per move a person made; the agent and the app move silently.
          if (outcome.source !== "user") return;
          const item = current.items.find((entry) => entry.key === move.key);
          if (item) announce(current.labels.position(item.label, move.to + 1, move.order.length));
        },
      };
    }, requestRender),
  );
  useLayoutEffect(() => model.reconcile());
  const settle = useSettleChange();

  const controller = useMemo<ReorderableListActions>(
    () => ({
      moveBefore: (key, beforeKey, source = "api") => model.move(key, { before: beforeKey }, source, "command"),
      moveAfter: (key, afterKey, source = "api") => model.move(key, { after: afterKey }, source, "command"),
      moveToStart: (key, source = "api") => model.move(key, "start", source, "command"),
      moveToEnd: (key, source = "api") => model.move(key, "end", source, "command"),
      // The surface sees the session end and lets go of the native gesture.
      cancel: (source = "api") => model.cancel(source),
    }),
    [model],
  );
  useLayoutEffect(() => control.api?.attach(controller), [control.api, controller]);

  const actions = useMemo(() => {
    // A controlled owner answers in its next render; the agent waits for it and reads the order.
    const settled = (status: ChangeStatus) =>
      settle(status, model.pendingOrder()?.join("\n"), () => model.order().join("\n"));
    return {
      moveBefore: action(isMovePair, ({ key, target }, source) => settled(controller.moveBefore(key, target, source))),
      moveAfter: action(isMovePair, ({ key, target }, source) => settled(controller.moveAfter(key, target, source))),
      moveToStart: action(isMoveKey, ({ key }, source) => settled(controller.moveToStart(key, source))),
      moveToEnd: action(isMoveKey, ({ key }, source) => settled(controller.moveToEnd(key, source))),
      cancel: action(noArgs, (_, source) => controller.cancel(source)),
      ...agent.actions,
    };
  }, [controller, model, settle, agent.actions]);

  const localOrder = useValueSnapshot(model.local);
  const session = useValueSnapshot(model.session);
  useAgentControl(control.agentId, {
    component: agent.component,
    role: agent.role,
    get name() {
      return latest.current.label;
    },
    get value() {
      return model.session.getSnapshot()?.key ?? null;
    },
    get state() {
      return { disabled: latest.current.disabled ?? false, busy: model.session.getSnapshot() !== undefined };
    },
    get options() {
      const { items } = latest.current;
      return model.order().map((key) => ({ key, name: items.find((item) => item.key === key)?.label ?? key }));
    },
    actions,
  });

  const order = useMemo(
    () => resolveOrder(control.items, control.order ?? localOrder),
    [control.items, control.order, localOrder],
  );

  /** VoiceOver and TalkBack actions for one item. Edge items only get the moves they can make. */
  const accessibilityActions = useMemo(() => {
    const labels = control.labels;
    const move = (key: string, target: ReorderTarget) => () => {
      model.move(key, target, "user", "accessibilityAction");
    };
    return (key: string): AccessibilityAction[] => {
      const item = control.items.find((entry) => entry.key === key);
      if (control.disabled || !item || item.disabled) return [];
      const reach = reorderNeighbors(order, key);
      const entries: [string, ReorderTarget | undefined][] = [
        [labels.movePrevious, reach.previous],
        [labels.moveNext, reach.next],
        [labels.moveToStart, reach.start],
        [labels.moveToEnd, reach.end],
      ];
      return entries.flatMap(([name, target]) => (target ? [{ name, perform: move(key, target) }] : []));
    };
  }, [control.labels, control.items, control.disabled, order, model]);

  return { model, order, session, controller, accessibilityActions };
}

export type ReorderState = ReturnType<typeof useReorderControl>;
