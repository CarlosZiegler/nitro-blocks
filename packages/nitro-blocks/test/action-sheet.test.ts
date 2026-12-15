import { expect, test } from "bun:test";
import { actionSheetPrimitive, cancelAction, pressActionSheetChoice, type ActionSheetAction } from "../src/components/action-sheet/primitive";

test("handles a disabled choice and a canceled destructive action", () => {
  const sources: string[] = [];
  const choice: ActionSheetAction = {
    id: "remove", label: "Remove", role: "destructive",
    onPress(details) {
      sources.push(details.source);
      if (details.source === "user") details.preventDefault();
    },
  };
  const open = { open: true, disabled: false };
  expect(pressActionSheetChoice({ ...open, open: false }, choice, "agent")).toBe("unavailable");
  expect(pressActionSheetChoice(open, { ...choice, disabled: true }, "agent")).toBe("disabled");
  expect(pressActionSheetChoice(open, choice, "user")).toBe("refused");
  expect(pressActionSheetChoice(open, choice, "agent")).toBe("accepted");
  expect(sources).toEqual(["user", "agent"]);
});

test("resolves one cancel role while a controller detaches only its own binding", () => {
  const first: ActionSheetAction = { id: "cancel", label: "Cancel", role: "cancel", onPress() {} };
  expect(cancelAction([first, { ...first, id: "second" }])).toBe(first);
  expect(cancelAction([])).toBeUndefined();
  const api = actionSheetPrimitive.createApi();
  const actions = { open: () => "accepted", press: () => "accepted", cancel: () => "accepted" } as const;
  const detach = api.attach(actions);
  const replacement = { ...actions };
  const detachReplacement = api.attach(replacement);
  detach();
  expect(api.current).toBe(replacement);
  detachReplacement();
  expect(api.current).toBeUndefined();
});
