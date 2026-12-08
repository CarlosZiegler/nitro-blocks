import { expect, test } from "bun:test";
import { REDACTED } from "../src/agent/registry";
import { secureFieldPrimitive } from "../src/components/secure-field/primitive";
import {
  createTextModel,
  errorAnnouncement,
  type EditorHandle,
  type TextOptions,
} from "../src/native/editing/text-model";
import { createTestDriver, createTestRegistry } from "../src/testing";

function mount(options: TextOptions, editor: EditorHandle | null = null) {
  let reconciles = 0;
  const model = createTextModel(
    () => options,
    false,
    () => editor,
    () => {
      reconciles += 1;
    },
  );
  return { model, reconciles: () => reconciles };
}

test("a secure field focuses only when its native editor is available and enabled", () => {
  let attempts = 0;
  const editor = {
    setValue() {},
    focus: () => {
      attempts += 1;
      return true;
    },
    blur: () => true,
  };
  expect(mount({ disabled: true }, editor).model.actions.focus()).toBe("disabled");
  expect(mount({}).model.actions.focus()).toBe("unavailable");
  expect(mount({}, editor).model.actions.focus("agent")).toBe("accepted");
  expect(attempts).toBe(1);
});

test("a typed secret that its owner refuses is rolled back in the native editor", () => {
  const field = mount({ value: "", onValueChange: (_, details) => details.preventDefault() });
  expect(field.model.actions.setValue("typed-sample", "user")).toBe("refused");
  expect(field.model.get()).toBe("");
  expect(field.reconciles()).toBe(1);
});

test("a secure field error is announced once and names no secret-bearing part", () => {
  expect(secureFieldPrimitive.parts).toEqual(["root", "label", "editor", "hint", "error"]);
  expect(errorAnnouncement(undefined, "Use at least 8 characters")).toBe(
    "Use at least 8 characters",
  );
  expect(errorAnnouncement("Use at least 8 characters", "Use at least 8 characters")).toBe(
    undefined,
  );
});

test("the registry shows a secure field as redacted and lets the agent do nothing but focus it", async () => {
  const registry = createTestRegistry();
  registry.setForeground("sign-in");
  const agent = createTestDriver(registry);
  let focused = 0;
  const run = () => {
    focused += 1;
    return "accepted" as const;
  };
  registry.register("sign-in", [], () => ({
    component: "SecureField",
    role: "textbox",
    name: "Password",
    secret: true,
    value: "sample-value",
    text: "sample-value is too short",
    state: { disabled: false },
    actions: {
      focus: { prepare: () => run },
      setValue: { prepare: () => run },
    },
  }));
  const entry = agent.snapshot()[0];
  if (!entry) throw new Error("Missing secure entry");
  expect(entry.value).toBe(REDACTED);
  expect(entry.text).toBeUndefined();
  expect(entry.actions).toEqual([{ name: "focus", confirm: false }]);
  expect(agent.query({ text: "sample-value" })).toEqual([]);
  expect(
    await agent.act({ steps: [{ ref: entry.ref, action: "setValue", args: "guess" }] }),
  ).toEqual([{ status: "unavailable" }]);
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "focus" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(focused).toBe(1);
});
