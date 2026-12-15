import { afterEach, expect, test } from "bun:test";
import { createElement } from "react";
import { createRegistry } from "../src/agent/registry";
import { createToaster } from "../src/components/toast/primitive";
import { compileForRenderTest } from "./compiled-renderer";

const { components, render, flush, nativeProps } = await compileForRenderTest<{
  AgentProvider: typeof import("../src/agent").AgentProvider;
  ThemeProvider: typeof import("../src/theme").ThemeProvider;
  Toast: typeof import("../src/components/toast").Toast;
}>(`
  export { AgentProvider } from "../src/agent";
  export { ThemeProvider } from "../src/theme";
  export { Toast } from "../src/components/toast/toast";
`);

const { AgentProvider, ThemeProvider, Toast } = components;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function mount(toaster: ReturnType<typeof createToaster>, reducedMotion = false) {
  const registry = createRegistry();
  registry.setForeground("home");
  render(
    createElement(
      AgentProvider,
      { registry, route: "home" },
      createElement(
        ThemeProvider,
        { scheme: "light", reducedMotion },
        createElement(Toast.Region, { toaster, dismissLabel: "Dismiss", onAnnounce() {} }),
      ),
    ),
  );
  // Let passive effects subscribe the region to the store.
  await sleep(10);
  return registry;
}

afterEach(() => render(null));

test("a dismissed toast fades out in its slot with its actions, focus and agent control withdrawn", async () => {
  const toaster = createToaster();
  const registry = await mount(toaster);
  flush(() => {
    toaster.show({
      id: "saved",
      message: "Draft saved",
      persistent: true,
      action: { id: "undo", label: "Undo", onPress() {} },
    });
  });
  expect(registry.query({ role: "status" }).map((entry) => entry.name)).toEqual(["Draft saved"]);
  expect(nativeProps("KitSemantics", "Undo")?.disabled).toBe(false);

  flush(() => {
    toaster.dismiss("saved");
  });
  // Gone from the store at once; still drawn while it fades.
  expect(toaster.getItems()).toEqual([]);
  expect(registry.query({ role: "status" })).toEqual([]);
  expect(nativeProps("KitSemantics", "Undo")?.disabled).toBe(true);
  expect(nativeProps("KitSemantics", "Dismiss")?.disabled).toBe(true);

  await sleep(250);
  flush(() => {});
  expect(nativeProps("KitSemantics", "Undo")).toBeUndefined();
});

test("an update by id re-registers the agent control under the new revision", async () => {
  const toaster = createToaster();
  const registry = await mount(toaster);
  flush(() => {
    toaster.show({ id: "upload", message: "Uploading", persistent: true });
    toaster.show({ id: "other", message: "Other", persistent: true });
  });
  const before = registry.query({ role: "status" }).map((entry) => entry.name);
  flush(() => {
    toaster.show({ id: "upload", message: "Uploaded", persistent: true });
  });
  expect(before).toEqual(["Uploading", "Other"]);
  // The agent sees the new revision; the stack order is the store's (see toast.test.ts).
  expect(registry.query({ role: "status" }).map((entry) => entry.name).sort()).toEqual(["Other", "Uploaded"]);
});

test("reduced motion removes a dismissed toast at once", async () => {
  const toaster = createToaster();
  await mount(toaster, true);
  flush(() => {
    toaster.show({ id: "saved", message: "Draft saved", persistent: true });
  });
  expect(nativeProps("KitSemantics", "Dismiss")).toBeDefined();
  flush(() => {
    toaster.dismiss("saved");
  });
  expect(nativeProps("KitSemantics", "Dismiss")).toBeUndefined();
});
