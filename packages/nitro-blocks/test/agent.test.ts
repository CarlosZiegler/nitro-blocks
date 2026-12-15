import { expect, test } from "bun:test";
import {
  action,
  noArgs,
  REDACTED,
  type AgentControl,
  type AgentSnapshotEntry,
} from "../src/agent/registry";
import { createTestDriver, createTestRegistry } from "../src/testing";

const confirmation = { message: "Delete record?", approveLabel: "Delete", cancelLabel: "Cancel" };
function firstRef(entries: AgentSnapshotEntry[]): string {
  const first = entries[0];
  if (!first) throw new Error("Missing registered control");
  return first.ref;
}

test("unmount, rebinding and leaving the foreground invalidate refs", async () => {
  const registry = createTestRegistry();
  const driver = createTestDriver(registry);
  const control = () => ({
    component: "Button",
    role: "button",
    name: "Open",
    actions: { press: action(noArgs, () => "accepted") },
  });
  registry.setForeground("list");
  const unregister = registry.register("list", ["rows"], control);
  registry.register("modal", [], control);
  const stale = firstRef(driver.query({ within: "rows" }));
  unregister();
  registry.register("list", ["rows"], control);
  const newRef = firstRef(driver.snapshot());
  expect(newRef).not.toBe(stale);
  expect(await driver.act({ steps: [{ ref: stale, action: "press" }] })).toEqual([
    { status: "stale-ref" },
  ]);
  registry.setForeground("modal");
  expect(driver.snapshot().map(({ scope }) => scope)).toEqual(["modal"]);
  registry.setForeground("list");
  expect(firstRef(driver.snapshot())).not.toBe(newRef);
});

test("secret values and derived descriptions are hidden, and the agent may only focus", async () => {
  const registry = createTestRegistry();
  const driver = createTestDriver(registry);
  registry.setForeground("account");
  registry.register("account", [], () => ({
    component: "SecureField",
    role: "textbox",
    name: "Password",
    secret: true,
    text: "hidden sample",
    value: "hidden sample",
    options: [{ key: "hidden sample", name: "hidden sample" }],
    actions: { focus: action(noArgs, () => "accepted"), clear: action(noArgs, () => "accepted") },
  }));
  const password = driver.query({ name: "password" });
  expect(password[0]).toMatchObject({
    value: REDACTED,
    actions: [{ name: "focus", confirm: false }],
  });
  expect(JSON.stringify(driver.snapshot())).not.toContain("hidden sample");
  expect(driver.query({ text: "hidden sample" })).toEqual([]);
  const ref = firstRef(password);
  expect(await driver.act({ steps: [{ ref, action: "clear" }] })).toEqual([
    { status: "unavailable" },
  ]);
  expect(await driver.act({ steps: [{ ref, action: "focus", args: "hidden sample" }] })).toEqual([
    { status: "invalid-arguments" },
  ]);
});

test("secret scopes redact group and control names before snapshot and query matching", async () => {
  const registry = createTestRegistry();
  registry.setForeground("account");
  registry.register("account", ["private"], () => ({
    component: "Tabs",
    role: "group",
    name: "Private account",
    options: [{ key: "account", name: "Private account" }],
  }), true);
  registry.register("account", ["private"], () => ({
    component: "Card",
    role: "button",
    name: "Private record",
    actions: { press: action(noArgs, () => "accepted") },
  }), true);
  registry.register("account", [], () => ({
    component: "Card",
    role: "button",
    name: "Public record",
  }));
  const entries = registry.query({ within: "private" });
  expect(entries.map(({ name, options, actions }) => ({ name, options, actions }))).toEqual([
    { name: REDACTED, options: undefined, actions: [] },
    { name: REDACTED, options: undefined, actions: [] },
  ]);
  expect(registry.query({ name: "Private" })).toEqual([]);
  expect(registry.query({ text: "Private" })).toEqual([]);
  expect(registry.query({ name: "Public" })).toHaveLength(1);
  const ref = firstRef(registry.query({ within: "private", role: "button", name: REDACTED }));
  expect(await registry.act({ steps: [{ ref, action: "press" }] })).toEqual([{ status: "unavailable" }]);
});

test("an approval is required and revalidated, and unmount ends a pending request", async () => {
  let dispatches = 0;
  let approve: (value: boolean) => void = () => {};
  let cancels = 0;
  const registry = createTestRegistry(() => ({
    approved: new Promise<boolean>((resolve) => {
      approve = resolve;
    }),
    cancel: () => {
      cancels += 1;
    },
  }));
  const driver = createTestDriver(registry);
  const press = action(
    noArgs,
    () => {
      dispatches += 1;
      return "accepted";
    },
    confirmation,
  );
  const control = (): AgentControl => ({
    component: "Button",
    role: "button",
    name: "Delete",
    actions: { press },
  });
  const unapproved = createTestRegistry();
  unapproved.setForeground("list");
  unapproved.register("list", [], control);
  const unapprovedRef = firstRef(unapproved.snapshot());
  expect(
    await unapproved.act({ steps: [{ ref: unapprovedRef, action: "press", approved: true }] }),
  ).toEqual([{ status: "confirmation-required" }]);

  registry.setForeground("list");
  registry.register("list", [], control);
  const steps = [{ ref: firstRef(driver.snapshot()), action: "press" }];
  const awaitingPerson = driver.act({ steps });
  expect(await driver.act({ steps })).toEqual([{ status: "confirmation-required" }]);
  expect(dispatches).toBe(0);
  approve(true);
  expect(await awaitingPerson).toEqual([{ status: "accepted" }]);
  expect(dispatches).toBe(1);

  const unmount = registry.register("list", [], control);
  const stale = driver.snapshot().at(-1)?.ref ?? "";
  const pending = driver.act({ steps: [{ ref: stale, action: "press" }] });
  unmount();
  expect(await pending).toEqual([{ status: "stale-ref" }]);
  expect(cancels).toBe(1);
  expect(dispatches).toBe(1);
});

test("disabled controls refuse dispatch and stop a sequence", async () => {
  const registry = createTestRegistry();
  const driver = createTestDriver(registry);
  registry.setForeground("list");
  let disabled = true;
  const press = action(noArgs, () => "accepted");
  registry.register("list", [], () => ({
    component: "Button",
    role: "button",
    name: "Save",
    state: { disabled },
    actions: { press },
  }));
  const step = { ref: firstRef(driver.snapshot()), action: "press" };
  expect(driver.snapshot()[0]?.actions).toEqual([]);
  expect(await driver.act({ steps: [step, step] })).toEqual([{ status: "disabled" }]);
  disabled = false;
  expect(await driver.act({ steps: [step] })).toEqual([{ status: "accepted" }]);
});
