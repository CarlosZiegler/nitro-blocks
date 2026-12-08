import { expect, test } from "bun:test";
import { createRegistry, action } from "../src/agent/registry";
import { pressDialogAction, resolveDialogActionStyle } from "../src/components/dialog/primitive";
import { defaultTokens } from "../src/theme";

test("custom dialog destructive actions use the danger text color in both schemes", () => {
  for (const tokens of Object.values(defaultTokens)) {
    const resolved = {
      layout: { minHeight: 44 },
      text: { color: tokens.colors.defaultForeground, fontSize: 18 },
    };
    expect(resolveDialogActionStyle(resolved, false, tokens)).toBe(resolved);
    expect(resolveDialogActionStyle(resolved, true, tokens)).toEqual({
      ...resolved,
      text: { color: tokens.colors.danger, fontSize: 18 },
    });
    expect(resolved.text.color).toBe(tokens.colors.defaultForeground);
  }
});

test("dialog actions respect disabled state, cancellation and closed presentations", () => {
  const item = {
    id: "save",
    label: "Save",
    onPress: (details: { preventDefault(): void }) => details.preventDefault(),
  };
  expect(pressDialogAction({ open: false, disabled: false }, item, "api")).toBe("unavailable");
  expect(
    pressDialogAction({ open: true, disabled: false }, { ...item, disabled: true }, "user"),
  ).toBe("disabled");
  expect(pressDialogAction({ open: true, disabled: false }, item, "agent")).toBe("refused");
});

test("presentation refs expire and only the requested protected item asks for approval", async () => {
  const prompts: string[] = [];
  const pressed: string[] = [];
  const registry = createRegistry(({ message }) => {
    prompts.push(message);
    return { approved: Promise.resolve(true), cancel() {} };
  });
  const button = () => ({ component: "Button", name: "Open", role: "button" });
  registry.register("route", [], button);
  registry.setForeground("route");
  const original = registry.snapshot()[0];
  const dismiss = registry.present("route", "dialog");
  const press = action(
    (id): id is string => id === "save" || id === "delete",
    (id) => {
      pressed.push(id);
      return "accepted";
    },
    (id) =>
      id === "delete"
        ? { message: "Delete file?", approveLabel: "Delete", cancelLabel: "Cancel" }
        : undefined,
  );
  registry.register("dialog", [], () => ({
    component: "Dialog",
    role: "dialog",
    name: "Files",
    actions: { press },
  }));
  const modal = registry.snapshot()[0];
  expect(await registry.act({ steps: [{ ref: original.ref, action: "press" }] })).toEqual([
    { status: "stale-ref" },
  ]);
  for (const args of ["save", "delete"]) {
    expect(await registry.act({ steps: [{ ref: modal.ref, action: "press", args }] })).toEqual([
      { status: "accepted" },
    ]);
  }
  expect(prompts).toEqual(["Delete file?"]);
  expect(pressed).toEqual(["save", "delete"]);
  dismiss();
  expect(registry.snapshot()[0].ref).not.toBe(original.ref);
  expect(
    await registry.act({ steps: [{ ref: modal.ref, action: "press", args: "save" }] }),
  ).toEqual([{ status: "stale-ref" }]);
});
