import { expect, test } from "bun:test";
import {
  createReorder,
  reorderNeighbors,
  resolveOrder,
  type ReorderCancel,
  type ReorderMove,
  type ReorderOptions,
  type ReorderOutcome,
} from "../src/components/reorderable-list/primitive";
import {
  dropIndicatorFrame,
  edgeVelocity,
  gridDropTarget,
  isRightToLeft,
  listDropTarget,
  type Frame,
} from "../src/components/reorderable-list/geometry";

const items = ["inbox", "savings", "cards", "travel"].map((key) => ({ key, label: key }));

function setup(options: Partial<ReorderOptions> = {}, requestRender?: () => void) {
  const log: string[] = [];
  const commits: [ReorderMove, ReorderOutcome][] = [];
  const cancels: ReorderCancel[] = [];
  const props: ReorderOptions = {
    items,
    onReorderRequest: (move, details) => log.push(`request ${move.key} ${move.from}->${move.to} ${details.source} ${details.reason}`),
    onReorderCommit: (move, outcome) => commits.push([move, outcome]),
    onReorderCancel: (cancel) => cancels.push(cancel),
    ...options,
  };
  const model = createReorder(() => props, requestRender);
  return { model, props, log, commits, cancels };
}

test("an uncontrolled move commits once with its source and reason", () => {
  const { model, log, commits } = setup();
  expect(model.move("cards", { before: "inbox" }, "agent", "command")).toBe("accepted");
  expect(model.order()).toEqual(["cards", "inbox", "savings", "travel"]);
  expect(log).toEqual(["request cards 2->0 agent command"]);
  expect(commits).toHaveLength(1);
  const [move, outcome] = commits[0]!;
  expect(move).toMatchObject({ key: "cards", from: 2, to: 0, previousKey: undefined, nextKey: "inbox" });
  expect(outcome).toEqual({ source: "agent", reason: "command" });
});

test("first and last positions: start, end, and the edges have no step beyond them", () => {
  const { model } = setup();
  expect(model.move("travel", "start", "api", "command")).toBe("accepted");
  expect(model.order()).toEqual(["travel", "inbox", "savings", "cards"]);
  expect(model.move("travel", "end", "api", "command")).toBe("accepted");
  expect(model.order()).toEqual(["inbox", "savings", "cards", "travel"]);
  expect(model.move("inbox", { after: "travel" }, "user", "accessibilityAction")).toBe("accepted");
  expect(model.order().at(-1)).toBe("inbox");

  const order = model.order();
  expect(reorderNeighbors(order, order[0]!)).toEqual({ previous: undefined, next: { after: order[1]! }, start: undefined, end: "end" });
  expect(reorderNeighbors(order, order.at(-1)!)).toEqual({
    previous: { before: order.at(-2)! },
    next: undefined,
    start: "start",
    end: undefined,
  });
});

test("a move that leaves the order unchanged is accepted without events", () => {
  const { model, log, commits } = setup();
  expect(model.move("inbox", "start", "api", "command")).toBe("accepted");
  expect(model.move("savings", { after: "inbox" }, "api", "command")).toBe("accepted");
  expect(log).toEqual([]);
  expect(commits).toEqual([]);
  expect(model.move("savings", { before: "savings" }, "api", "command")).toBe("unavailable");
  expect(model.move("missing", "start", "api", "command")).toBe("unavailable");
  expect(model.move("savings", { before: "missing" }, "api", "command")).toBe("unavailable");
});

test("the owner refuses a move with preventDefault and hears a refused cancel", () => {
  const { model, cancels, commits } = setup({
    onReorderRequest: (_, details) => details.preventDefault(),
  });
  expect(model.move("travel", "start", "user", "accessibilityAction")).toBe("refused");
  expect(model.order()).toEqual(items.map((item) => item.key));
  expect(commits).toEqual([]);
  expect(cancels).toEqual([{ key: "travel", source: "user", reason: "refused" }]);
});

test("a controlled move waits for the owner's render and commits only if the order arrived", () => {
  const { model, props, commits, cancels } = setup({ order: ["inbox", "savings", "cards", "travel"] });
  expect(model.move("cards", "start", "agent", "command")).toBe("requested");
  expect(model.pendingOrder()).toEqual(["cards", "inbox", "savings", "travel"]);
  props.order = ["cards", "inbox", "savings", "travel"];
  model.reconcile();
  expect(commits.map(([move, outcome]) => [move.key, outcome.reason])).toEqual([["cards", "command"]]);

  expect(model.move("travel", "start", "user", "drag")).toBe("requested");
  props.order = [...props.order];
  model.reconcile();
  expect(cancels).toEqual([{ key: "travel", source: "user", reason: "refused" }]);
  expect(model.order()).toEqual(["cards", "inbox", "savings", "travel"]);
});

test("a controlled owner that keeps the same order reference refuses in the next commit, with no late commit", () => {
  let renders = 0;
  const order = ["inbox", "savings", "cards", "travel"];
  const { model, props, commits, cancels } = setup({ order }, () => renders++);
  expect(model.move("travel", "start", "agent", "command")).toBe("requested");
  expect(renders).toBe(1);
  // The owner ignored the request: the component's own render commits with the same reference.
  model.reconcile();
  expect(cancels).toEqual([{ key: "travel", source: "agent", reason: "refused" }]);
  expect(model.pendingOrder()).toBeUndefined();
  // A later, unrelated change to the order the request asked for is not reported as that move.
  props.order = ["travel", "inbox", "savings", "cards"];
  model.reconcile();
  expect(commits).toEqual([]);
  expect(cancels).toHaveLength(1);
});

test("a controlled request settles against concurrent removals in the owner's render", () => {
  const { model, props, commits, cancels } = setup({ order: ["inbox", "savings", "cards", "travel"] });
  // The moved item itself leaves while the owner also reorders: the request ends as itemRemoved.
  expect(model.move("cards", "start", "user", "accessibilityAction")).toBe("requested");
  props.items = items.filter((item) => item.key !== "cards");
  props.order = ["cards", "inbox", "savings", "travel"];
  model.reconcile();
  expect(cancels).toEqual([{ key: "cards", source: "user", reason: "itemRemoved" }]);
  expect(commits).toEqual([]);

  // Another item leaves in the same render that applies the move: it commits with the shown order.
  props.items = items;
  props.order = ["inbox", "savings", "cards", "travel"];
  model.reconcile();
  expect(model.move("travel", { before: "savings" }, "user", "drag")).toBe("requested");
  props.items = items.filter((item) => item.key !== "inbox");
  props.order = ["travel", "savings", "cards"];
  model.reconcile();
  expect(commits).toHaveLength(1);
  expect(commits[0]![0]).toMatchObject({ key: "travel", to: 0, previousKey: undefined, nextKey: "savings", order: ["travel", "savings", "cards"] });
});

test("disabled collections and items refuse to move or lift", () => {
  const locked = setup({ disabled: true });
  expect(locked.model.move("cards", "start", "api", "command")).toBe("disabled");
  expect(locked.model.begin("cards", "user")).toBe("disabled");
  const pinned = setup({ items: [{ key: "pinned", label: "Pinned", disabled: true }, ...items] });
  expect(pinned.model.move("pinned", "end", "api", "command")).toBe("disabled");
  expect(pinned.model.move("travel", { before: "pinned" }, "api", "command")).toBe("accepted");
});

test("a drag ends in one move at its last target", () => {
  const { model, log, commits } = setup();
  expect(model.begin("inbox", "user")).toBe("accepted");
  expect(model.begin("savings", "user")).toBe("unavailable");
  model.retarget({ after: "savings" });
  model.retarget({ after: "cards" });
  expect(model.session.getSnapshot()).toEqual({ key: "inbox", source: "user", target: { after: "cards" } });
  expect(model.drop("user")).toBe("accepted");
  expect(model.order()).toEqual(["savings", "cards", "inbox", "travel"]);
  expect(log).toEqual(["request inbox 0->2 user drag"]);
  expect(commits).toHaveLength(1);
  expect(model.session.getSnapshot()).toBeUndefined();
});

test("cancel and a drop in place end the drag without a move", () => {
  const { model, cancels, commits } = setup();
  model.begin("savings", "user");
  model.retarget({ before: "travel" });
  expect(model.cancel("agent")).toBe("accepted");
  expect(model.cancel("agent")).toBe("unavailable");
  model.begin("savings", "user");
  model.retarget({ before: "cards" });
  expect(model.drop("user")).toBe("unavailable");
  expect(commits).toEqual([]);
  expect(cancels).toEqual([
    { key: "savings", source: "agent", reason: "cancel" },
    { key: "savings", source: "user", reason: "cancel" },
  ]);
  expect(model.order()).toEqual(items.map((item) => item.key));
});

test("removing the dragged item or its target mid-drag ends the drag as itemRemoved", () => {
  const { model, props, cancels } = setup();
  model.begin("cards", "user");
  model.retarget({ before: "savings" });
  props.items = items.filter((item) => item.key !== "cards");
  model.reconcile();
  expect(model.session.getSnapshot()).toBeUndefined();
  expect(model.drop("user")).toBe("unavailable");

  props.items = items;
  model.begin("travel", "user");
  model.retarget({ before: "inbox" });
  props.items = items.filter((item) => item.key !== "inbox");
  model.reconcile();
  expect(cancels).toEqual([
    { key: "cards", source: "user", reason: "itemRemoved" },
    { key: "travel", source: "user", reason: "itemRemoved" },
  ]);
  // The uncontrolled order forgot "cards" while it was gone; it came back at the end.
  expect(model.order()).toEqual(["savings", "travel", "cards"]);
});

test("order resolution drops unknown keys and appends new items", () => {
  expect(resolveOrder(items, ["travel", "ghost", "travel", "inbox"])).toEqual(["travel", "inbox", "savings", "cards"]);
  const { model, props } = setup({ defaultOrder: ["travel", "inbox"] });
  expect(model.order()).toEqual(["travel", "inbox", "savings", "cards"]);
  props.items = [...items, { key: "goals", label: "Goals" }];
  model.reconcile();
  expect(model.order()).toEqual(["travel", "inbox", "savings", "cards", "goals"]);
});

const row = (y: number): Frame => ({ x: 0, y, width: 300, height: 50 });

test("list targets follow the finger past item middles and skip the dragged item", () => {
  const order = ["a", "b", "c", "d"];
  const frames = new Map([["a", row(0)], ["b", row(50)], ["c", row(100)], ["d", row(150)]]);
  expect(listDropTarget(order, "b", 10, frames)).toEqual({ before: "a" });
  expect(listDropTarget(order, "b", 60, frames)).toEqual({ before: "c" });
  expect(listDropTarget(order, "b", 190, frames)).toEqual({ after: "d" });
  expect(listDropTarget(order, "b", 10, new Map())).toBeUndefined();
  expect(dropIndicatorFrame({ before: "c" }, frames, "vertical", 2)).toEqual({ x: 0, y: 99, width: 300, height: 2 });
  expect(dropIndicatorFrame({ after: "d" }, frames, "vertical", 2)).toEqual({ x: 0, y: 199, width: 300, height: 2 });
});

test("grid targets pick the nearest tile and the side under the finger, mirrored right to left", () => {
  const tile = (x: number, y: number): Frame => ({ x, y, width: 60, height: 60 });
  const order = ["a", "b", "c", "d"];
  const ltr = new Map([["a", tile(0, 0)], ["b", tile(80, 0)], ["c", tile(0, 80)], ["d", tile(80, 80)]]);
  expect(isRightToLeft(order, ltr)).toBe(false);
  expect(gridDropTarget("a", { x: 85, y: 10 }, ltr, false)).toEqual({ before: "b" });
  expect(gridDropTarget("a", { x: 130, y: 100 }, ltr, false)).toEqual({ after: "d" });
  expect(gridDropTarget("a", { x: 300, y: 100 }, ltr, false)).toEqual({ after: "d" });
  const rtl = new Map([["a", tile(80, 0)], ["b", tile(0, 0)], ["c", tile(80, 80)], ["d", tile(0, 80)]]);
  expect(isRightToLeft(order, rtl)).toBe(true);
  expect(gridDropTarget("a", { x: 50, y: 10 }, rtl, true)).toEqual({ before: "b" });
  expect(dropIndicatorFrame({ before: "b" }, rtl, "grid", 4, true)).toEqual({ x: 58, y: 0, width: 4, height: 60 });
});

test("auto-scroll speeds up toward either edge and rests in the middle", () => {
  const viewport = { x: 0, y: 100, width: 300, height: 600 };
  expect(edgeVelocity(400, viewport, 60, 900)).toBe(0);
  expect(edgeVelocity(100, viewport, 60, 900)).toBe(-900);
  expect(edgeVelocity(130, viewport, 60, 900)).toBe(-450);
  expect(edgeVelocity(670, viewport, 60, 900)).toBe(450);
  expect(edgeVelocity(800, viewport, 60, 900)).toBe(900);
});
