import { expect, test } from "bun:test";
import { menuActions, pressMenuItem } from "../src/components/menu/primitive";
import { menuNodes } from "../src/components/menu/menu-nodes";

test("dispatches the selected item once and refuses disabled or closed items", () => {
  const sources: string[] = [];
  const item = {
    id: "copy",
    label: "Copy",
    onPress: (details: { source: string }) => {
      sources.push(details.source);
    },
  };
  const open = { open: true, disabled: false };
  expect(pressMenuItem(open, item, "agent")).toBe("accepted");
  expect(pressMenuItem(open, { ...item, disabled: true }, "user")).toBe("disabled");
  expect(pressMenuItem({ ...open, open: false }, item, "api")).toBe("unavailable");
  expect(sources).toEqual(["agent"]);
});

test("uses the current item handler and honors its cancellation for every source", () => {
  const sources: string[] = [];
  const item = {
    id: "stop",
    label: "Stop",
    onPress(details: import("../src/core").ActionDetails) {
      sources.push(details.source);
      details.preventDefault();
    },
  };
  const state = { open: true, disabled: false };
  for (const source of ["user", "api", "agent"] as const) {
    expect(pressMenuItem(state, item, source)).toBe("refused");
  }
  expect(pressMenuItem(state, undefined, "user")).toBe("unavailable");
  expect(pressMenuItem({ ...state, disabled: true }, item, "user")).toBe("disabled");
  expect(sources).toEqual(["user", "api", "agent"]);
});

test("keeps menu section titles, submenu parents, symbols and checkmarks", () => {
  const commands = [{
    label: "Sort",
    items: [{
      id: "sort", label: "Sort by", icon: "arrow.up.arrow.down", items: [
        { id: "name", label: "Name", icon: "textformat", selected: true, onPress() {} },
      ],
    }],
  }];
  expect(menuNodes(commands)).toEqual([
    expect.objectContaining({ kind: "group", label: "Sort", parent: -1 }),
    expect.objectContaining({ kind: "submenu", id: "sort", parent: 0, icon: "arrow.up.arrow.down" }),
    expect.objectContaining({ kind: "item", id: "name", parent: 1, icon: "textformat", selected: true }),
  ]);
});

test("disables descendants and exposes only action IDs across levels", () => {
  const groups = [{ items: [
    { id: "parent", label: "Parent", disabled: true, items: [
      { id: "child", label: "Child", items: [
        { id: "delete", label: "Delete", destructive: true, onPress() {} },
      ] },
    ] },
    { id: "copy", label: "Copy", onPress() {} },
  ] }];
  const actions = menuActions(groups);
  expect(actions.map(({ id, disabled }) => [id, !!disabled])).toEqual([["delete", true], ["copy", false]]);
  expect(menuNodes(groups)[3]).toMatchObject({ id: "delete", disabled: true, destructive: true });
});
