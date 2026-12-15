import { expect, test } from "bun:test";
import { REDACTED } from "../src/agent/registry";
import type { ActionSource } from "../src/core";
import { createTestDriver, createTestRegistry } from "../src/testing";
import {
  createToaster,
  mergeToastPresence,
  withoutLeftToasts,
  resolveToastRegionLayout,
  toastAnnouncementKey,
  toastDurationMs,
  toastIdentity,
} from "../src/components/toast/primitive";
import { buildToastAgentControl, isToastPressArgs } from "../src/components/toast/toast-agent";

function fakeScheduler() {
  let nextHandle = 1;
  const pending = new Map<number, { fn: () => void; ms: number }>();
  return {
    schedule: (fn: () => void, ms: number) => {
      const id = nextHandle++;
      pending.set(id, { fn, ms });
      return id;
    },
    cancel: (handle: unknown) => {
      pending.delete(handle as number);
    },
    pending,
    fireAll() {
      for (const [id, entry] of [...pending.entries()]) {
        pending.delete(id);
        entry.fn();
      }
    },
  };
}

test("toast region offsets honor part styles and direct layout props", () => {
  expect(resolveToastRegionLayout("bottom", 16, { gap: 8 }, undefined)).toEqual({ bottom: 16, gap: 8 });
  expect(resolveToastRegionLayout("top", 16, undefined, undefined)).toEqual({ top: 16 });
  expect(resolveToastRegionLayout("bottom", 16, { bottom: 96 }, undefined)).toEqual({ bottom: 96 });
  expect(resolveToastRegionLayout("bottom", 16, { top: 48 }, undefined)).toEqual({ top: 48 });
  expect(resolveToastRegionLayout("top", 16, { top: 48 }, { top: 80 })).toEqual({ top: 80 });
  expect(resolveToastRegionLayout("top", 16, { top: 48 }, { top: undefined, bottom: 72 })).toEqual({
    top: undefined, bottom: 72,
  });
  expect(resolveToastRegionLayout("bottom", 16, undefined, { bottom: undefined })).toEqual({ bottom: 16 });
  expect(resolveToastRegionLayout("top", 16, { top: 48 }, { top: undefined })).toEqual({ top: 16 });
});

test("toast queue deduplicates passive messages, caps visible count, and auto-dismisses", () => {
  const timers = fakeScheduler();
  const toaster = createToaster({
    maxVisible: 2,
    schedule: timers.schedule,
    cancel: timers.cancel,
  });

  const first = toaster.show({ message: "Saved", variant: "success" });
  const duplicate = toaster.show({ message: "Saved", variant: "success" });
  expect(duplicate).toBe(first);
  expect(toaster.getItems()).toHaveLength(1);
  expect(timers.pending.size).toBe(1);

  const second = toaster.show({ message: "Offline", variant: "error" });
  const third = toaster.show({ message: "Synced", variant: "info" });
  expect(toaster.getItems().map((item) => item.id)).toEqual([second, third]);
  expect(timers.pending.size).toBe(2);

  timers.fireAll();
  expect(toaster.getItems()).toEqual([]);
});

test("legacy toast variants and matching intents share a toast and refresh its timer", () => {
  const timers = fakeScheduler();
  const toaster = createToaster({ schedule: timers.schedule, cancel: timers.cancel });
  const danger = toaster.show({ message: "Upload failed", variant: "error", durationMs: 1000 });
  expect([...timers.pending.keys()]).toEqual([1]);
  expect(toaster.show({ message: "Upload failed", intent: "danger" })).toBe(danger);
  expect([...timers.pending.keys()]).toEqual([2]);

  const info = toaster.show({ message: "Upload failed", intent: "default" });
  expect(info).not.toBe(danger);
  expect(toaster.show({ message: "Upload failed", variant: "info" })).toBe(info);
  expect(toaster.getItems().map(({ id }) => id)).toEqual([danger, info]);
  expect([...timers.pending.keys()]).toEqual([2, 4]);
});

test("toast action preserves source, honors disabled/refused, and dismisses when accepted", () => {
  const timers = fakeScheduler();
  const toaster = createToaster({ schedule: timers.schedule, cancel: timers.cancel });
  const sources: ActionSource[] = [];

  const disabledId = toaster.show({
    message: "Archived",
    persistent: true,
    action: {
      id: "undo",
      label: "Undo",
      disabled: true,
      onPress: () => {
        throw new Error("Unexpected disabled action");
      },
    },
  });
  expect(toaster.pressAction(disabledId, "undo", "agent")).toBe("disabled");
  expect(toaster.getItems()).toHaveLength(1);

  const refusedId = toaster.show({
    message: "Queued",
    persistent: true,
    action: {
      id: "retry",
      label: "Retry",
      onPress: (details) => details.preventDefault(),
    },
  });
  expect(toaster.pressAction(refusedId, "retry", "user")).toBe("refused");
  expect(toaster.getItems().some((item) => item.id === refusedId)).toBe(true);

  const actionableId = toaster.show({
    message: "Deleted item",
    persistent: true,
    action: {
      id: "undo",
      label: "Undo",
      onPress: (details) => sources.push(details.source),
    },
  });
  expect(toaster.pressAction(actionableId, "wrong", "agent")).toBe("unavailable");
  expect(toaster.pressAction(actionableId, "undo", "agent")).toBe("accepted");
  expect(sources).toEqual(["agent"]);
  expect(toaster.getItems().some((item) => item.id === actionableId)).toBe(false);
});

test("dismiss respects cancellation and reading-time duration gives extra room for actions", () => {
  const toaster = createToaster({ schedule: () => 0, cancel: () => {} });
  let block = true;
  const sources: ActionSource[] = [];
  const id = toaster.show({
    message: "Upload failed",
    variant: "error",
    persistent: true,
    onDismiss: (details) => {
      sources.push(details.source);
      if (block) details.preventDefault();
    },
  });

  expect(toaster.dismiss(id, "agent")).toBe("refused");
  expect(toaster.getItems()).toHaveLength(1);
  block = false;
  expect(toaster.dismiss(id, "user")).toBe("accepted");
  expect(toaster.getItems()).toHaveLength(0);
  expect(toaster.dismiss(id, "api")).toBe("unavailable");
  expect(sources).toEqual(["agent", "user"]);

  expect(toastDurationMs("Saved", false)).toBeLessThan(5000);
  expect(toastDurationMs("Saved", true)).toBe(5000);
  expect(toastDurationMs("x".repeat(300), false)).toBe(7000);

  expect(isToastPressArgs({ actionId: "undo" })).toBe(true);
  expect(isToastPressArgs({ actionId: "" })).toBe(false);
  expect(isToastPressArgs("undo")).toBe(false);
  expect(isToastPressArgs(undefined)).toBe(false);
});

test("replacing a toast under the same id bumps revision, identity, and announcement key", () => {
  const toaster = createToaster({ schedule: () => 0, cancel: () => {} });
  toaster.show({ id: "upload", message: "Uploading", variant: "info", persistent: true });
  const first = toaster.getItems()[0]!;

  // Deduplicated passive toast keeps its revision and announcement key.
  toaster.show({ message: "Saved", variant: "success", persistent: true });
  const passiveFirst = toaster.getItems()[1]!;
  toaster.show({ message: "Saved", variant: "success", persistent: true });
  const passiveSecond = toaster.getItems()[1]!;
  expect(toastAnnouncementKey(passiveSecond)).toBe(toastAnnouncementKey(passiveFirst));

  // Replacing an explicit-id toast creates a new revision, identity, and announcement key.
  toaster.show({ id: "upload", message: "Upload failed", variant: "error", persistent: true });
  const replaced = toaster.getItems().find((item) => item.id === "upload")!;
  expect(replaced.revision).toBeGreaterThan(first.revision);
  expect(toastIdentity(replaced)).not.toBe(toastIdentity(first));
  expect(toastIdentity(replaced, "custom-id")).not.toBe(toastIdentity(first, "custom-id"));
  expect(toastAnnouncementKey(replaced)).not.toBe(toastAnnouncementKey(first));
});

test("toast agent control redacts name in secret scope and omits disabled confirmed actions", async () => {
  let confirmCalls = 0;
  const registry = createTestRegistry(() => {
    confirmCalls += 1;
    return {
      approved: Promise.resolve(true),
      cancel: () => {},
    };
  });
  const driver = createTestDriver(registry);
  registry.setForeground("security");

  const toaster = createToaster({ schedule: () => 0, cancel: () => {} });
  toaster.show({
    id: "otp",
    message: "Backup code 942188 copied",
    variant: "info",
    persistent: true,
    action: {
      id: "copy",
      label: "Copy again",
      onPress: () => {},
    },
  });
  const secretRecord = toaster.getItems()[0]!;

  registry.register("security", ["secret-group"], () =>
    buildToastAgentControl({ toaster, toast: secretRecord, secretScope: true }),
  );

  const secretSnapshot = driver.snapshot();
  expect(secretSnapshot).toHaveLength(1);
  expect(secretSnapshot[0]).toMatchObject({
    name: REDACTED,
    value: REDACTED,
    actions: [],
  });
  expect(JSON.stringify(secretSnapshot)).not.toContain("942188");
  expect(driver.query({ name: "942188" })).toEqual([]);
  expect(driver.query({ text: "942188" })).toEqual([]);

  // Disabled confirmed action must not be advertised and must not open confirmation prompt.
  const confirm = { message: "Delete?", approveLabel: "Delete", cancelLabel: "Cancel" };
  toaster.show({
    id: "disabled-action",
    message: "Locked item",
    variant: "info",
    persistent: true,
    action: {
      id: "delete",
      label: "Delete",
      disabled: true,
      confirm,
      onPress: () => {},
    },
  });
  const disabledRecord = toaster.getItems().find((item) => item.id === "disabled-action")!;
  registry.register("security", ["actions"], () =>
    buildToastAgentControl({ toaster, toast: disabledRecord, secretScope: false }),
  );
  const locked = driver.query({ name: "Locked item" })[0]!;
  expect(locked.actions).toEqual([{ name: "dismiss", confirm: false }]);
  expect(
    await driver.act({ steps: [{ ref: locked.ref, action: "press", args: { actionId: "delete" } }] }),
  ).toEqual([{ status: "unavailable" }]);
  expect(confirmCalls).toBe(0);
});

test("normalizes intents while retaining the source and explicit symbol", () => {
  const toaster = createToaster({ maxVisible: 5 });
  for (const intent of ["default", "accent", "success", "warning", "danger"] as const) {
    toaster.show({ message: intent, intent, icon: "link", persistent: true }, "user");
  }
  expect(toaster.getItems().map(({ intent, icon, source }) => [intent, icon, source])).toEqual([
    ["default", "link", "user"], ["accent", "link", "user"], ["success", "link", "user"],
    ["warning", "link", "user"], ["danger", "link", "user"],
  ]);
  toaster.show({ message: "Failed", variant: "error", persistent: true });
  expect(toaster.getItems().at(-1)).toMatchObject({ variant: "error", intent: "danger", source: "api" });
});

test("ignores an elapsed timer that was replaced while its callback was queued", () => {
  const callbacks: (() => void)[] = [];
  const toaster = createToaster({ schedule: (callback) => callbacks.push(callback), cancel() {} });
  toaster.show({ message: "Draft saved", intent: "success" });
  toaster.show({ message: "Draft saved", intent: "success" });
  expect(callbacks).toHaveLength(2);
  callbacks[0]();
  expect(toaster.getItems()).toHaveLength(1);
  callbacks[1]();
  expect(toaster.getItems()).toHaveLength(0);
});

test("updating a toast by id keeps its place in the stack and its timer follows the update", () => {
  const scheduler = fakeScheduler();
  const toaster = createToaster({ schedule: scheduler.schedule, cancel: scheduler.cancel });
  toaster.show({ id: "upload", message: "Uploading", persistent: true });
  toaster.show({ id: "sync", message: "Syncing", persistent: true });
  toaster.show({ id: "upload", message: "Uploaded", durationMs: 3000 });
  expect(toaster.getItems().map((item) => [item.id, item.message])).toEqual([
    ["upload", "Uploaded"],
    ["sync", "Syncing"],
  ]);
  expect([...scheduler.pending.values()].map((entry) => entry.ms)).toEqual([3000]);
  scheduler.fireAll();
  expect(toaster.getItems().map((item) => item.id)).toEqual(["sync"]);
});

test("an update in place does not evict another toast", () => {
  const toaster = createToaster({ maxVisible: 2, schedule: () => 0, cancel: () => {} });
  toaster.show({ id: "a", message: "A", persistent: true });
  toaster.show({ id: "b", message: "B", persistent: true });
  toaster.show({ id: "a", message: "A again", persistent: true });
  expect(toaster.getItems().map((item) => item.id)).toEqual(["a", "b"]);
});

test("presence keeps a removed toast in its slot while it fades and revives it in place", () => {
  const toaster = createToaster({ maxVisible: 5, schedule: () => 0, cancel: () => {} });
  toaster.show({ id: "a", message: "A", persistent: true });
  toaster.show({ id: "b", message: "B", persistent: true });
  toaster.show({ id: "c", message: "C", persistent: true });
  let presence = mergeToastPresence([], toaster.getItems(), true);
  const shape = () => presence.map((entry) => `${entry.toast.id}${entry.leaving ? "-" : ""}`);
  expect(shape()).toEqual(["a", "b", "c"]);

  toaster.dismiss("b");
  presence = mergeToastPresence(presence, toaster.getItems(), true);
  expect(shape()).toEqual(["a", "b-", "c"]);

  // An update in place keeps the same slot; a new id joins the end.
  toaster.show({ id: "a", message: "A2", persistent: true });
  toaster.show({ id: "d", message: "D", persistent: true });
  presence = mergeToastPresence(presence, toaster.getItems(), true);
  expect(shape()).toEqual(["a", "b-", "c", "d"]);
  expect(presence[0]?.toast.message).toBe("A2");

  // Shown again with its id while leaving: back in its slot.
  toaster.show({ id: "b", message: "B again", persistent: true });
  presence = mergeToastPresence(presence, toaster.getItems(), true);
  expect(shape()).toEqual(["a", "b", "c", "d"]);

  toaster.dismiss("c");
  presence = mergeToastPresence(presence, toaster.getItems(), true);
  presence = withoutLeftToasts(presence, new Set(["c", "a"]));
  expect(shape()).toEqual(["a", "b", "d"]);
});

test("without motion a removed toast leaves at once", () => {
  const toaster = createToaster({ schedule: () => 0, cancel: () => {} });
  toaster.show({ id: "a", message: "A", persistent: true });
  const presence = mergeToastPresence([], toaster.getItems(), false);
  toaster.dismiss("a");
  expect(mergeToastPresence(presence, toaster.getItems(), false)).toEqual([]);
});
