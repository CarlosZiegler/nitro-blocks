import { startTransition, Suspense, use, useLayoutEffect, useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { registerView } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Alert, alertPrimitive, type AlertActions } from "nitro-blocks/alert";
import type { ActionSource, Controller } from "nitro-blocks/core";
import { createTestDriver } from "nitro-blocks/testing";
import { NativeSemanticsView } from "../../../packages/nitro-blocks/src/native/semantics/NativeSemanticsView.nitro";

it("keeps alerts without an onClose handler read-only for agents", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);

  function example(open?: boolean, onClose?: () => void) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <Alert.Root title="Upload failed" intent="danger" open={open} onClose={onClose} />
      </AgentProvider>
    );
  }

  const mounted = await render(example());
  const entry = agent.query({ role: "alert", name: "Upload failed" })[0];
  if (!entry) throw new Error("Missing persistent Alert");
  const dismiss = { steps: [{ ref: entry.ref, action: "dismiss" }] };
  expect(entry.actions).toEqual([]);
  expect(await agent.act(dismiss)).toEqual([{ status: "unavailable" }]);
  expect(agent.snapshot()).toEqual([entry]);

  await mounted.rerender(example(true, () => {}));
  expect(agent.snapshot()[0]?.actions.map(({ name }) => name)).toEqual(["dismiss"]);
  await mounted.rerender(example(true));
  expect(agent.snapshot()[0]?.actions).toEqual([]);
  expect(await agent.act(dismiss)).toEqual([{ status: "unavailable" }]);
  await mounted.unmount();
});

it("advertises dismiss after the close handler commits", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  let enableClose: (() => void) | undefined;
  let resume!: () => void;
  const pending = new Promise<void>((resolve) => { resume = resolve; });
  let attemptedEnable = false;

  function WaitForHandler({ enabled }: { enabled: boolean }) {
    if (enabled) {
      attemptedEnable = true;
      use(pending);
    }
    return null;
  }

  function Example() {
    const [enabled, setEnabled] = useState(false);
    useLayoutEffect(() => {
      enableClose = () => startTransition(() => setEnabled(true));
    }, []);
    return (
      <Suspense fallback={null}>
        <Alert.Root title="Upload failed" onClose={enabled ? () => {} : undefined} />
        <WaitForHandler enabled={enabled} />
      </Suspense>
    );
  }

  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <Example />
    </AgentProvider>,
  );
  if (!enableClose) throw new Error("Missing mounted Alert");

  enableClose();
  await waitFor(() => expect(attemptedEnable).toBe(true));
  expect(agent.snapshot()[0]?.actions).toEqual([]);
  resume();
  await waitFor(() => expect(agent.snapshot()[0]?.actions.map(({ name }) => name)).toEqual(["dismiss"]));
  await mounted.unmount();
});

it("dismisses through the origin-aware close control in both visibility modes", async () => {
  const hosts: NativeSemanticsView[] = [];
  const api = alertPrimitive.createApi();
  registerView("KitSemantics", () => {
    const host = new NativeSemanticsView();
    hosts.push(host);
    return host;
  });

  function activate(fromTouch: boolean) {
    const host = hosts.findLast((node) => node.role === "button" && node.label === "Dismiss");
    expect(host?.onActivate).toBeUndefined();
    const callback = host?.onActivateWithOrigin;
    if (!callback) throw new Error("Missing origin-aware close control");
    callback(fromTouch);
  }

  try {
    const mounted = await render(<Alert.Root api={api} title="Profile saved" onClose={() => {}} />);
    activate(false);
    expect(api.current?.getState().open).toBe(false);

    await mounted.rerender(<ApprovedAlert api={api} />);
    activate(true);
    await waitFor(() => expect(api.current?.getState().open).toBe(false));
    await mounted.unmount();
  } finally {
    registerView("KitSemantics", () => new NativeSemanticsView());
  }
});

it("dismisses through the agent once, keeps a prevented alert, and requests a controlled close", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = alertPrimitive.createApi();
  const seen: string[] = [];

  function example(id: string, open?: boolean) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <Alert.Root
          agentId="notice"
          api={api}
          title="Profile saved"
          description="Your changes are stored."
          intent="success"
          onClose={(details) => {
            seen.push(`${id}:${details.source}`);
            if (id === "blocked") details.preventDefault();
          }}
          open={open}
        />
      </AgentProvider>
    );
  }

  const mounted = await render(example("first"));
  const entry = agent.query({ role: "alert", name: "Profile saved" })[0];
  if (!entry) throw new Error("Missing mounted Alert");
  expect(entry.actions.map((item) => item.name)).toEqual(["dismiss"]);
  expect(entry.text).toBe("Your changes are stored.");

  await mounted.rerender(example("second"));
  const rebound = agent.query({ role: "alert", name: "Profile saved" })[0];
  if (!rebound) throw new Error("Missing rebound Alert");
  expect(await agent.act({ steps: [{ ref: rebound.ref, action: "dismiss" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(seen).toEqual(["second:agent"]);
  expect(api.current?.getState().open).toBe(false);
  await waitFor(() => expect(agent.snapshot()).toEqual([]));
  expect(api.current?.dismiss("user")).toBe("disabled");

  await mounted.rerender(example("blocked", true));
  expect(api.current?.dismiss("user")).toBe("refused");
  expect(api.current?.getState().open).toBe(true);
  expect(seen[seen.length - 1]).toBe("blocked:user");

  await mounted.rerender(
    <AgentProvider registry={registry} route="catalog">
      <Alert.Root
        api={api}
        title="Update ready"
        intent="accent"
        open
        onClose={(details: { source: ActionSource; preventDefault(): void }) => {
          seen.push(`controlled:${details.source}`);
        }}
      />
    </AgentProvider>,
  );
  expect(api.current?.dismiss("api")).toBe("requested");
  expect(api.current?.getState().open).toBe(true);

  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(agent.snapshot()).toEqual([]);
});

function ApprovedAlert({ api }: { api: Controller<AlertActions> }) {
  const [open, setOpen] = useState(true);
  return (
    <Alert.Root
      agentId="approved"
      api={api}
      title="Update ready"
      description="A new version is available."
      intent="accent"
      open={open}
      onClose={() => setOpen(false)}
    />
  );
}

it("removes a controlled alert and its agent ref when the owner approves dismiss", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = alertPrimitive.createApi();

  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ApprovedAlert api={api} />
    </AgentProvider>,
  );
  const entry = agent.query({ role: "alert", name: "Update ready" })[0];
  if (!entry) throw new Error("Missing mounted Alert");

  expect(await agent.act({ steps: [{ ref: entry.ref, action: "dismiss" }] })).toEqual([
    { status: "accepted" },
  ]);
  await waitFor(() => {
    expect(agent.query({ role: "alert", name: "Update ready" })).toEqual([]);
  });
  expect(api.current?.getState().open).toBe(false);
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "dismiss" }] })).toEqual([
    { status: "stale-ref" },
  ]);

  await mounted.unmount();
  expect(api.current).toBeUndefined();
});

it("keeps controller and agent dismissals on committed props during a suspended close", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = alertPrimitive.createApi();
  const seen: boolean[] = [];
  let startClose: (() => void) | undefined;
  let resume!: () => void;
  const pending = new Promise<void>((resolve) => {
    resume = resolve;
  });
  let attemptedClose = false;

  function WaitForClose({ open }: { open: boolean }) {
    if (!open) {
      attemptedClose = true;
      use(pending);
    }
    return null;
  }

  function Example() {
    const [open, setOpen] = useState(true);
    useLayoutEffect(() => {
      startClose = () => startTransition(() => setOpen(false));
    }, []);
    return (
      <Suspense fallback={null}>
        <Alert.Root
          api={api}
          title="Update ready"
          open={open}
          intent={open ? "accent" : "success"}
          onClose={() => seen.push(open)}
        />
        <WaitForClose open={open} />
      </Suspense>
    );
  }

  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <Example />
    </AgentProvider>,
  );
  const entry = agent.query({ role: "alert", name: "Update ready" })[0];
  if (!entry || !startClose) throw new Error("Missing mounted Alert");

  startClose();
  await waitFor(() => expect(attemptedClose).toBe(true));
  expect(agent.query({ role: "alert", name: "Update ready" })[0]?.ref).toBe(entry.ref);
  expect(api.current?.getState()).toMatchObject({ open: true, intent: "accent" });
  expect(api.current?.dismiss()).toBe("requested");
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "dismiss" }] })).toEqual([
    { status: "refused" },
  ]);
  expect(seen).toEqual([true, true]);

  resume();
  await waitFor(() => expect(agent.query({ role: "alert", name: "Update ready" })).toEqual([]));
  expect(api.current?.getState()).toMatchObject({ open: false, intent: "success" });
  expect(api.current?.dismiss()).toBe("disabled");
  await mounted.unmount();
});
