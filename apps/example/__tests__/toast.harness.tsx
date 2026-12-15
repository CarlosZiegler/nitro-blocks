import { expect, it, render, waitFor } from "nitro-ui-harness";
import { registerView, type ViewRef } from "nitro-ui-renderer";
import { NativeSemanticsView } from "../../../packages/nitro-blocks/src/native/semantics/NativeSemanticsView.nitro";
import { AgentProvider, AgentScope, createAgentRegistry, REDACTED } from "nitro-blocks/agent";
import { ThemeProvider } from "nitro-blocks/theme";
import type { ActionSource } from "nitro-blocks/core";
import { Toast, createToaster, toastPrimitive, type ToastActionConfig } from "nitro-blocks/toast";
import { createTestDriver, createTestRegistry } from "nitro-blocks/testing";

it("announces each toast once and lets the agent press its action or dismiss", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const toaster = createToaster();
  const api = toastPrimitive.createApi();
  const announced: string[] = [];
  const actionSources: ActionSource[] = [];

  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <Toast.Region
        toaster={toaster}
        api={api}
        dismissLabel="Dismiss"
        onAnnounce={(message) => announced.push(message)}
      />
    </AgentProvider>,
  );

  api.current?.show({
    message: "Archived note",
    variant: "success",
    persistent: true,
    action: {
      id: "undo",
      label: "Undo",
      onPress: (details) => actionSources.push(details.source),
    },
  });

  await waitFor(() => {
    expect(agent.query({ role: "status", name: "Archived note" }).length).toBe(1);
    expect(announced).toEqual(["Archived note"]);
  });

  const entry = agent.query({ role: "status", name: "Archived note" })[0];
  if (!entry) throw new Error("Missing mounted Toast");
  expect(entry.value).toBe("success");
  expect(entry.actions).toEqual([
    { name: "dismiss", confirm: false },
    { name: "press", confirm: false },
  ]);

  expect(
    await agent.act({ steps: [{ ref: entry.ref, action: "press", args: { actionId: "wrong" } }] }),
  ).toEqual([{ status: "unavailable" }]);
  expect(
    await agent.act({ steps: [{ ref: entry.ref, action: "press", args: { actionId: "undo" } }] }),
  ).toEqual([{ status: "accepted" }]);
  expect(actionSources).toEqual(["agent"]);

  await waitFor(() => {
    expect(agent.query({ role: "status", name: "Archived note" })).toEqual([]);
  });

  const staleRef = entry.ref;
  expect(await agent.act({ steps: [{ ref: staleRef, action: "dismiss" }] })).toEqual([
    { status: "stale-ref" },
  ]);

  // Passive toast announces once even when deduplicated, and agent dismiss removes it.
  api.current?.show({ message: "Saved draft", variant: "info", persistent: true });
  api.current?.show({ message: "Saved draft", variant: "info", persistent: true });
  await waitFor(() => {
    expect(agent.query({ role: "status", name: "Saved draft" }).length).toBe(1);
  });
  expect(announced).toEqual(["Archived note", "Saved draft"]);

  const draft = agent.query({ role: "status", name: "Saved draft" })[0];
  if (!draft) throw new Error("Missing passive Toast");
  expect(await agent.act({ steps: [{ ref: draft.ref, action: "dismiss" }] })).toEqual([
    { status: "accepted" },
  ]);
  await waitFor(() => {
    expect(agent.query({ role: "status", name: "Saved draft" })).toEqual([]);
  });

  await mounted.unmount();
  toaster.dispose();
  expect(api.current).toBeUndefined();
});

it("invalidates refs and pending approvals on same-id replacement, announces replacements, redacts secret scopes, and hides disabled actions", async () => {
  let confirmCalls = 0;
  let cancels = 0;
  let actionPresses = 0;
  const registry = createTestRegistry(() => {
    confirmCalls += 1;
    return {
      approved: new Promise<boolean>(() => {}),
      cancel: () => {
        cancels += 1;
      },
    };
  });
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const toaster = createToaster();
  const secretToaster = createToaster();
  const announced: string[] = [];

  const sharedAction: ToastActionConfig = {
    id: "retry",
    label: "Retry",
    confirm: { message: "Retry upload?", approveLabel: "Retry", cancelLabel: "Cancel" },
    onPress: () => {
      actionPresses += 1;
    },
  };

  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <Toast.Region toaster={toaster} onAnnounce={(message) => announced.push(message)} />
      <AgentScope id="vault" secret>
        <Toast.Region toaster={secretToaster} onAnnounce={() => {}} />
      </AgentScope>
    </AgentProvider>,
  );

  toaster.show({
    id: "upload",
    message: "Uploading",
    variant: "info",
    persistent: true,
    action: sharedAction,
  });

  await waitFor(() => {
    expect(agent.query({ role: "status", name: "Uploading" }).length).toBe(1);
    expect(announced).toEqual(["Uploading"]);
  });

  const first = agent.query({ role: "status", name: "Uploading" })[0]!;
  const pendingApproval = agent.act({
    steps: [{ ref: first.ref, action: "press", args: { actionId: "retry" } }],
  });
  expect(confirmCalls).toBe(1);

  // Replace under the exact same explicit id and reused action config.
  toaster.show({
    id: "upload",
    message: "Upload failed",
    variant: "error",
    persistent: true,
    action: sharedAction,
  });

  await waitFor(() => {
    expect(agent.query({ role: "status", name: "Upload failed" }).length).toBe(1);
    expect(announced).toEqual(["Uploading", "Upload failed"]);
  });

  expect(await pendingApproval).toEqual([{ status: "stale-ref" }]);
  expect(cancels).toBe(1);
  expect(actionPresses).toBe(0);

  const replacement = agent.query({ role: "status", name: "Upload failed" })[0]!;
  expect(replacement.ref).not.toBe(first.ref);
  expect(await agent.act({ steps: [{ ref: first.ref, action: "dismiss" }] })).toEqual([
    { status: "stale-ref" },
  ]);

  // Disabled confirmed action is omitted from snapshot actions and never prompts.
  toaster.show({
    id: "locked",
    message: "Action unavailable",
    variant: "info",
    persistent: true,
    action: {
      ...sharedAction,
      disabled: true,
    },
  });
  await waitFor(() => {
    expect(agent.query({ role: "status", name: "Action unavailable" }).length).toBe(1);
  });
  const locked = agent.query({ role: "status", name: "Action unavailable" })[0]!;
  expect(locked.actions).toEqual([{ name: "dismiss", confirm: false }]);
  expect(
    await agent.act({ steps: [{ ref: locked.ref, action: "press", args: { actionId: "retry" } }] }),
  ).toEqual([{ status: "unavailable" }]);
  expect(confirmCalls).toBe(1);

  // Secret scope redacts Toast name and omits message text from snapshots and queries.
  secretToaster.show({
    id: "otp",
    message: "Recovery token 731904",
    variant: "info",
    persistent: true,
  });
  await waitFor(() => {
    expect(agent.query({ within: "vault", role: "status" }).length).toBe(1);
  });
  const secretEntry = agent.query({ within: "vault", role: "status" })[0]!;
  expect(secretEntry.name).toBe(REDACTED);
  expect(secretEntry.value).toBe(REDACTED);
  expect(secretEntry.actions).toEqual([]);
  expect(JSON.stringify(agent.snapshot())).not.toContain("731904");
  expect(agent.query({ name: "731904" })).toEqual([]);
  expect(agent.query({ text: "731904" })).toEqual([]);

  await mounted.unmount();
  toaster.dispose();
  secretToaster.dispose();
});

it("renders a warning toast through the themed opaque fallback and keeps its agent intent", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("route");
  const toaster = createToaster();
  toaster.show({ message: "Nearly full", intent: "warning", persistent: true, icon: "externaldrive" });
  const appearance: boolean[] = [];
  const mounted = await render(
    <ThemeProvider scheme="dark" glass={false} reducedMotion>
      <AgentProvider registry={registry} route="route">
        <Toast.Region toaster={toaster} placement="top"
          styles={{ item: ({ state }) => {
            appearance.push(state.glass);
            return {};
          } }}
        />
      </AgentProvider>
    </ThemeProvider>,
  );
  await waitFor(() => {
    expect(registry.query({ role: "status" })[0]?.value).toBe("warning");
    expect(appearance).toContain(false);
  });
  await mounted.unmount();
  toaster.dispose();
});

/** Records each toast's root: the one Semantics view that sets isUserInteractionEnabled. */
function captureToastRoots() {
  const roots: NativeSemanticsView[] = [];
  registerView("KitSemantics", (props) => {
    const view = new NativeSemanticsView();
    if (props?.isUserInteractionEnabled !== undefined) roots.push(view);
    return view;
  });
  return {
    roots,
    restore() {
      registerView("KitSemantics", () => new NativeSemanticsView());
    },
  };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const top = (view: ViewRef | NativeSemanticsView | undefined) => view?.getFrameInWindow().y ?? Number.NaN;

it("updates a toast in place, fades a dismissed one in its slot and then slides its neighbour up", async () => {
  const captured = captureToastRoots();
  try {
    const toaster = createToaster();
    const mounted = await render(
      <ThemeProvider scheme="light">
        <Toast.Region toaster={toaster} placement="top" dismissLabel="Dismiss" onAnnounce={() => {}} />
      </ThemeProvider>,
    );
    toaster.show({ id: "a", message: "Uploading photos", persistent: true });
    toaster.show({ id: "b", message: "Draft saved", persistent: true });
    toaster.show({ id: "c", message: "Connected", persistent: true });
    await waitFor(() => expect(captured.roots.length).toBe(3));
    const [a, b, c] = captured.roots;
    await sleep(400);
    const slots = { a: top(a), b: top(b), c: top(c) };
    expect(slots.a).toBeLessThan(slots.b);
    expect(slots.b).toBeLessThan(slots.c);

    // Same id: the same native item, same slot, no second entrance.
    toaster.show({ id: "a", message: "Uploaded 12 photos", persistent: true });
    await sleep(50);
    expect(captured.roots.length).toBe(3);
    expect(top(a)).toBeCloseTo(slots.a, 0);
    expect(a?.opacity).toBeCloseTo(1);

    // Dismissed: out of the store at once, still in its slot while it fades.
    toaster.dismiss("b");
    expect(toaster.getItems().map((item) => item.id)).toEqual(["a", "c"]);
    await sleep(60);
    expect(top(c)).toBeCloseTo(slots.c, 0);
    expect(b?.accessibilityHidden).toBe(true);

    // After the exit, the neighbour springs into the freed slot from where it was.
    await waitFor(() => expect(top(c)).toBeLessThan(slots.c - 1));
    await waitFor(() => expect(Math.abs(top(c) - slots.b)).toBeLessThan(1));
    await mounted.unmount();
  } finally {
    captured.restore();
  }
});

it("drops a dismissed toast at once under reduced motion", async () => {
  const captured = captureToastRoots();
  try {
    const toaster = createToaster();
    const mounted = await render(
      <ThemeProvider scheme="light" reducedMotion>
        <Toast.Region toaster={toaster} placement="top" dismissLabel="Dismiss" onAnnounce={() => {}} />
      </ThemeProvider>,
    );
    toaster.show({ id: "a", message: "Uploading photos", persistent: true });
    toaster.show({ id: "b", message: "Draft saved", persistent: true });
    await waitFor(() => expect(captured.roots.length).toBe(2));
    const [a, b] = captured.roots;
    await sleep(30);
    const first = top(a);
    expect(a?.opacity).toBeCloseTo(1);
    toaster.dismiss("a");
    await sleep(30);
    expect(Math.abs(top(b) - first)).toBeLessThan(1);
    await mounted.unmount();
  } finally {
    captured.restore();
  }
});
