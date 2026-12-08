import { expect, test } from "bun:test";
import { createRegistry, REDACTED } from "../src/agent/registry";
import type { ActionSource } from "../src/core";
import {
  createSwipeActionsModel,
  createSwipeGroupCoordinator,
  planSwipeActionSlots,
  resolveSwipeActionTone,
  shouldCloseAction,
  shouldCollapseAction,
  type SwipeAction,
  type SwipeActionDetails,
  type SwipeActionsOptions,
  type SwipeEdge,
} from "../src/components/swipe-actions/primitive";

const leading: SwipeAction[] = [
  { id: "unread", label: "Unread", icon: "envelope.badge", tone: "accent" },
  { id: "pin", label: "Pin", icon: "pin", tone: "warning", closeOnTrigger: false },
];

const trailing: SwipeAction[] = [
  { id: "archive", label: "Archive", icon: "archivebox", tone: "accent" },
  { id: "delete", label: "Delete", icon: "trash", destructive: true },
];

test("uncontrolled open and close transitions enforce available edges", () => {
  const events: [SwipeEdge, ActionSource][] = [];
  const model = createSwipeActionsModel(() => ({
    leading,
    trailing,
    onOpenChange: (edge, { source }) => events.push([edge, source]),
  }));

  expect(model.get()).toBe("none");
  expect(model.actions.open("trailing", "user")).toBe("accepted");
  expect(model.get()).toBe("trailing");
  expect(model.actions.open("leading", "api")).toBe("accepted");
  expect(model.get()).toBe("leading");
  expect(model.actions.close("agent")).toBe("accepted");
  expect(model.get()).toBe("none");
  expect(events).toEqual([
    ["trailing", "user"],
    ["leading", "api"],
    ["none", "agent"],
  ]);
});

test("opening an edge with no configured actions returns unavailable", () => {
  const model = createSwipeActionsModel(() => ({ trailing }));
  expect(model.actions.open("leading")).toBe("unavailable");
  expect(model.get()).toBe("none");
  expect(model.actions.open("trailing")).toBe("accepted");
  expect(model.get()).toBe("trailing");
});

test("triggering a non-destructive action closes the tray unless closeOnTrigger is false", () => {
  const triggered: [string, SwipeActionDetails][] = [];
  const model = createSwipeActionsModel(() => ({
    leading,
    trailing,
    defaultOpenEdge: "leading",
    onAction: (id, details) => triggered.push([id, details]),
  }));

  const pinOutcome = model.trigger("pin", "user", "tap");
  expect(pinOutcome).toEqual({ status: "accepted", collapse: false, close: false, edge: "leading" });
  expect(model.get()).toBe("leading");

  const unreadOutcome = model.trigger("unread", "user", "full-swipe");
  expect(unreadOutcome).toEqual({ status: "accepted", collapse: false, close: true, edge: "leading" });
  expect(model.get()).toBe("none");
  expect(triggered.map(([id, d]) => [id, d.trigger, d.edge, d.destructive])).toEqual([
    ["pin", "tap", "leading", false],
    ["unread", "full-swipe", "leading", false],
  ]);
});

test("destructive action marks the row collapsed and reset restores it", () => {
  const model = createSwipeActionsModel(() => ({
    leading,
    trailing,
    defaultOpenEdge: "trailing",
  }));

  const outcome = model.trigger("delete", "user", "accessibility");
  expect(outcome).toEqual({ status: "accepted", collapse: true, close: false, edge: "trailing" });
  expect(model.isCollapsed()).toBe(true);
  expect(model.get()).toBe("none");
  // Collapsed row rejects further opens until reset.
  expect(model.actions.open("leading")).toBe("disabled");
  expect(model.actions.trigger("archive")).toBe("disabled");

  expect(model.actions.reset()).toBe("accepted");
  expect(model.isCollapsed()).toBe(false);
  expect(model.actions.open("leading")).toBe("accepted");
});

test("preventDefault on action or per-action onPress refuses without collapsing or closing", () => {
  const perAction: string[] = [];
  const rootAction: string[] = [];
  const guarded: SwipeAction[] = [
    {
      id: "delete",
      label: "Delete",
      destructive: true,
      onPress: (details) => {
        perAction.push(details.source);
        details.preventDefault();
      },
    },
  ];
  const model = createSwipeActionsModel(() => ({
    trailing: guarded,
    defaultOpenEdge: "trailing",
    onAction: (id) => rootAction.push(id),
  }));

  const outcome = model.trigger("delete", "user", "tap");
  expect(outcome).toEqual({ status: "refused", collapse: false, close: false, edge: "trailing" });
  expect(perAction).toEqual(["user"]);
  expect(rootAction).toEqual([]);
  expect(model.isCollapsed()).toBe(false);
  expect(model.get()).toBe("trailing");
});

test("disabled and controlled options respect refusal and settlement", async () => {
  const options: SwipeActionsOptions = {
    leading,
    trailing,
    openEdge: "none",
  };
  const model = createSwipeActionsModel(
    () => options,
    undefined,
    async (_, expected) => {
      await Promise.resolve();
      return options.openEdge === expected ? "accepted" : "refused";
    },
  );

  const req = model.setOpenEdge("trailing", "agent");
  expect(req.status).toBe("requested");
  options.openEdge = "trailing";
  expect(await req.settled).toBe("accepted");

  options.disabled = true;
  expect(model.actions.open("leading")).toBe("disabled");
  expect(model.actions.trigger("archive")).toBe("disabled");
  expect(model.actions.close()).toBe("disabled");
});

test("group coordinator keeps at most one row open and supports closeAll", () => {
  const coordinator = createSwipeGroupCoordinator();
  const closed: [string, ActionSource][] = [];
  const unsubA = coordinator.register("a", (source) => closed.push(["a", source]));
  const unsubB = coordinator.register("b", (source) => closed.push(["b", source]));

  coordinator.notifyOpened("a", "user");
  expect(coordinator.activeRow).toBe("a");
  coordinator.notifyOpened("b", "user");
  expect(coordinator.activeRow).toBe("b");
  expect(closed).toEqual([["a", "user"]]);

  coordinator.closeAll("api");
  expect(coordinator.activeRow).toBeUndefined();
  expect(closed).toEqual([
    ["a", "user"],
    ["a", "api"],
    ["b", "api"],
  ]);

  unsubA();
  unsubB();
});

test("a full swipe that stays open settles a closed row on that edge", () => {
  const model = createSwipeActionsModel(() => ({ leading, trailing }));
  expect(model.get()).toBe("none");
  const outcome = model.trigger("pin", "user", "full-swipe");
  expect(outcome).toEqual({ status: "accepted", collapse: false, close: false, edge: "leading" });
  expect(model.get()).toBe("leading");
});

test("action slots stay at least 44 and overflow the rest", () => {
  expect(planSwipeActionSlots(2, 76, 320)).toEqual({
    visibleCount: 2,
    directCount: 2,
    trayWidth: 152,
    slotWidth: 76,
  });
  const five = planSwipeActionSlots(5, 76, 320);
  expect(five.visibleCount).toBe(5);
  expect(five.trayWidth).toBeCloseTo(320 * 0.82);
  expect(five.slotWidth).toBeGreaterThanOrEqual(44);
  expect(planSwipeActionSlots(7, 76, 320)).toEqual({
    visibleCount: 7,
    directCount: 7,
    trayWidth: 308,
    slotWidth: 44,
  });
  expect(planSwipeActionSlots(8, 76, 320)).toEqual({
    visibleCount: 7,
    directCount: 6,
    trayWidth: 308,
    slotWidth: 44,
  });
  expect(planSwipeActionSlots(3, 76, 100)).toEqual({
    visibleCount: 2,
    directCount: 1,
    trayWidth: 88,
    slotWidth: 44,
  });
  expect(planSwipeActionSlots(1, 76, 40)).toEqual({
    visibleCount: 1,
    directCount: 1,
    trayWidth: 40,
    slotWidth: 40,
  });
  expect(planSwipeActionSlots(3, 76, 44)).toMatchObject({ visibleCount: 1, directCount: 0, slotWidth: 44 });
});

test("action helper defaults follow destructive semantics", () => {
  expect(resolveSwipeActionTone({ id: "d", label: "Delete", destructive: true })).toBe("danger");
  expect(resolveSwipeActionTone({ id: "a", label: "Archive" })).toBe("default");
  expect(resolveSwipeActionTone({ id: "d", label: "Delete", destructive: true, tone: "warning" })).toBe("warning");
  expect(shouldCollapseAction({ id: "d", label: "Delete", destructive: true })).toBe(true);
  expect(shouldCollapseAction({ id: "d", label: "Delete", destructive: true, collapseOnTrigger: false })).toBe(false);
  expect(shouldCloseAction({ id: "a", label: "Archive" })).toBe(true);
  expect(shouldCloseAction({ id: "p", label: "Pin", closeOnTrigger: false })).toBe(false);
});

test("secret agent scope redacts swipe row open state", () => {
  const agent = createRegistry();
  agent.setForeground("inbox");
  agent.register("inbox", [], () => ({
    component: "SwipeActions",
    role: "group",
    name: "Private message",
    value: "trailing",
    secret: true,
  }));
  expect(agent.snapshot()[0]?.value).toBe(REDACTED);
});
