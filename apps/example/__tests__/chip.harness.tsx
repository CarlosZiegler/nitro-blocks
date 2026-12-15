import { useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { registerView } from "nitro-ui-renderer";
import { AgentProvider, type Confirmation } from "nitro-blocks/agent";
import { Chip, chipPrimitive } from "nitro-blocks/chip";
import type { ActionSource } from "nitro-blocks/core";
import { createTestDriver, createTestRegistry } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";
import { NativeSemanticsView } from "../../../packages/nitro-blocks/src/native/semantics/NativeSemanticsView.nitro";

it("settles controlled Chip toggles on acceptance and refusal and gates agent removal on removeConfirm", async () => {
  const prompts: Confirmation[] = [];
  let approveConfirm = false;
  const registry = createTestRegistry((confirmation) => {
    prompts.push(confirmation);
    return {
      approved: Promise.resolve(approveConfirm),
      cancel() {},
    };
  });
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const filterApi = chipPrimitive.createApi();
  const unconfirmedRemoveApi = chipPrimitive.createApi();
  const sources: ActionSource[] = [];
  let removedUnconfirmed = false;
  let removedConfirmed = false;

  function Example({ accept, disabled }: { accept: boolean; disabled: boolean }) {
    const [selected, setSelected] = useState(false);
    return (
      <AgentProvider registry={registry} route="catalog">
        <ThemeProvider scheme="light">
          <Chip.Root
            label="Unread"
            variant="soft"
            color="accent"
            selected={selected}
            disabled={disabled}
            api={filterApi}
            onToggle={(next, details) => {
              sources.push(details.source);
              if (accept) setSelected(next);
            }}
          />
          <Chip.Root
            label="Draft"
            variant="secondary"
            removeLabel="Remove Draft"
            api={unconfirmedRemoveApi}
            onRemove={(details) => {
              removedUnconfirmed = true;
              sources.push(details.source);
            }}
          />
          <Chip.Root
            label="Design"
            variant="secondary"
            icon="paintbrush"
            removeLabel="Remove Design"
            removeConfirm={() => ({
              message: "Design entfernen?",
              approveLabel: "Entfernen",
              cancelLabel: "Abbrechen",
            })}
            onRemove={(details) => {
              removedConfirmed = true;
              sources.push(details.source);
            }}
          />
        </ThemeProvider>
      </AgentProvider>
    );
  }

  const mounted = await render(<Example accept={false} disabled={false} />);
  const unread = agent.query({ role: "button", name: "Unread" })[0];
  const draft = agent.query({ role: "group", name: "Draft" })[0];
  const draftRemove = agent.query({ role: "button", name: "Remove Draft" })[0];
  const design = agent.query({ role: "group", name: "Design" })[0];
  const designRemove = agent.query({ role: "button", name: "Remove Design" })[0];
  if (!unread || !draft || !draftRemove || !design || !designRemove) {
    throw new Error("Missing mounted Chip");
  }

  // Controlled refusal: controller returns requested and agent settles to refused.
  expect(unread.actions).toEqual([{ name: "toggle", confirm: false }]);
  expect(await agent.act({ steps: [{ ref: unread.ref, action: "toggle" }] })).toEqual([
    { status: "refused" },
  ]);
  expect(agent.query({ role: "button", name: "Unread" })[0]?.state?.selected).toBe(false);
  expect(filterApi.current?.toggle()).toBe("requested");
  expect(agent.query({ role: "button", name: "Unread" })[0]?.state?.selected).toBe(false);

  // Without removeConfirm, neither the group nor Chip.Remove exposes an agent remove action,
  // while imperative/touch removal still works.
  expect(draft.actions).toEqual([]);
  expect(draftRemove.actions).toEqual([]);
  expect(await agent.act({ steps: [{ ref: draft.ref, action: "remove" }] })).toEqual([
    { status: "unavailable" },
  ]);
  expect(await agent.act({ steps: [{ ref: draftRemove.ref, action: "remove" }] })).toEqual([
    { status: "unavailable" },
  ]);
  expect(unconfirmedRemoveApi.current?.remove("user")).toBe("accepted");
  expect(removedUnconfirmed).toBe(true);

  // With removeConfirm, both group and Chip.Remove require confirmation before invoking onRemove.
  expect(design.actions).toEqual([{ name: "remove", confirm: true }]);
  expect(designRemove.actions).toEqual([{ name: "remove", confirm: true }]);
  expect(await agent.act({ steps: [{ ref: design.ref, action: "remove" }] })).toEqual([
    { status: "cancelled" },
  ]);
  expect(removedConfirmed).toBe(false);
  approveConfirm = true;
  expect(await agent.act({ steps: [{ ref: design.ref, action: "remove" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(removedConfirmed).toBe(true);
  expect(prompts[0]).toEqual({
    message: "Design entfernen?",
    approveLabel: "Entfernen",
    cancelLabel: "Abbrechen",
  });

  // Controlled acceptance: agent settles to accepted and committed state updates.
  await mounted.rerender(<Example accept disabled={false} />);
  expect(await agent.act({ steps: [{ ref: unread.ref, action: "toggle" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(agent.query({ role: "button", name: "Unread" })[0]?.state?.selected).toBe(true);
  expect(filterApi.current?.toggle()).toBe("requested");
  await waitFor(() => {
    expect(agent.query({ role: "button", name: "Unread" })[0]?.state?.selected).toBe(false);
  });

  await mounted.rerender(<Example accept disabled />);
  expect(await agent.act({ steps: [{ ref: unread.ref, action: "toggle" }] })).toEqual([
    { status: "disabled" },
  ]);
  await mounted.unmount();
  expect(filterApi.current).toBeUndefined();
  expect(await agent.act({ steps: [{ ref: unread.ref, action: "toggle" }] })).toEqual([
    { status: "stale-ref" },
  ]);
  expect(sources).toEqual(["agent", "api", "user", "agent", "agent", "api"]);
});

it("renders selectable+removable Chip toggle and remove targets as siblings inside a non-activating container", async () => {
  const nodes: NativeSemanticsView[] = [];
  registerView("KitSemantics", () => {
    const native = new NativeSemanticsView();
    nodes.push(native);
    return native;
  });

  const mounted = await render(
    <ThemeProvider scheme="light">
      <Chip.Root
        label="Priority"
        selectable
        defaultSelected
        removeLabel="Remove Priority"
        onToggle={() => {}}
        onRemove={() => {}}
      />
    </ThemeProvider>,
  );

  try {
    const group = nodes.find((node) => node.role === "group" && node.label === "Priority");
    const toggle = nodes.find((node) => node.role === "button" && node.label === "Priority");
    const remove = nodes.find((node) => node.role === "button" && node.label === "Remove Priority");
    if (!group || !toggle || !remove) {
      throw new Error("Missing expected Semantics nodes for selectable+removable Chip");
    }
    expect(group.onActivateWithOrigin).toBeUndefined();
    expect(toggle.onActivateWithOrigin).toBeDefined();
    expect(remove.onActivateWithOrigin).toBeDefined();
    expect(toggle.parent?.layoutNodePtr).toBe(group.layoutNodePtr);
    expect(remove.parent?.layoutNodePtr).toBe(group.layoutNodePtr);
  } finally {
    await mounted.unmount();
    registerView("KitSemantics", () => new NativeSemanticsView());
  }
});

it("preserves explicit Chip children and uses the caller's sibling remove slot once", async () => {
  const nodes: NativeSemanticsView[] = [];
  const sources: ActionSource[] = [];
  const api = chipPrimitive.createApi();
  registerView("KitSemantics", () => {
    const native = new NativeSemanticsView();
    nodes.push(native);
    return native;
  });

  function WrappedRemove() {
    return <Chip.Remove />;
  }

  const mounted = await render(
    <Chip.Root label="Design" selectable removeLabel="Remove Design" onRemove={() => {}} api={api}>
      <Chip.Label />
    </Chip.Root>,
  );

  try {
    expect(nodes.map((node) => [node.role, node.label])).toEqual([["button", "Design"]]);
    expect(api.current?.remove()).toBe("accepted");

    await mounted.rerender(
      <Chip.Root
        label="Design"
        selectable
        removeLabel="Remove Design"
        onRemove={(details) => sources.push(details.source)}
      >
        <Chip.Label />
        <WrappedRemove />
      </Chip.Root>,
    );
    const wrapped = nodes.filter((node) => node.label === "Remove Design");
    expect(wrapped).toHaveLength(1);
    expect(wrapped[0]?.parent?.layoutNodePtr).toBe(
      nodes.find((node) => node.role === "button" && node.label === "Design")?.layoutNodePtr,
    );
    nodes.length = 0;

    await mounted.rerender(
      <Chip.Root
        key="sibling-slot"
        label="Design"
        selectable
        removeLabel="Remove Design"
        removeSlot={<WrappedRemove />}
        onRemove={(details) => sources.push(details.source)}
      >
        <Chip.Label />
      </Chip.Root>,
    );
    const group = nodes.find((node) => node.role === "group" && node.label === "Design");
    const toggle = nodes.find((node) => node.role === "button" && node.label === "Design");
    const removes = nodes.filter((node) => node.label === "Remove Design");
    expect(group).toBeDefined();
    expect(toggle).toBeDefined();
    expect(removes).toHaveLength(1);
    expect(toggle?.parent?.layoutNodePtr).toBe(group?.layoutNodePtr);
    expect(removes[0]?.parent?.layoutNodePtr).toBe(group?.layoutNodePtr);
    removes[0]?.onActivateWithOrigin?.(false);
    expect(sources).toEqual(["user"]);
  } finally {
    await mounted.unmount();
    registerView("KitSemantics", () => new NativeSemanticsView());
  }
});

it("ignores boolean Chip remove slots in both the controller and native anatomy", async () => {
  const nodes: NativeSemanticsView[] = [];
  registerView("KitSemantics", () => {
    const native = new NativeSemanticsView();
    nodes.push(native);
    return native;
  });
  const api = chipPrimitive.createApi();
  const mounted = await render(
    <>
      <Chip.Root label="False slot" selectable removeSlot={false} api={api} />
      <Chip.Root label="True slot" selectable removeSlot={true} />
    </>,
  );
  try {
    expect(nodes.map((node) => [node.role, node.label])).toEqual([
      ["button", "False slot"],
      ["button", "True slot"],
    ]);
    expect(api.current?.remove()).toBe("unavailable");
  } finally {
    await mounted.unmount();
    registerView("KitSemantics", () => new NativeSemanticsView());
  }
});

it("keeps an uncontrolled filter, refuses a handler-less controlled toggle, and rebinds Remove", async () => {
  const registry = createTestRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const filterApi = chipPrimitive.createApi();
  const staticApi = chipPrimitive.createApi();
  const removeApi = chipPrimitive.createApi();
  let agentId = "tag-a";

  function example() {
    return (
      <AgentProvider registry={registry} route="catalog">
        <ThemeProvider scheme="light">
          <Chip.Root label="Unread" selectable api={filterApi} />
          <Chip.Root label="Inbox" api={staticApi} />
          <Chip.Root
            label="Design"
            removable
            agentId={agentId}
            api={removeApi}
            confirm={{ message: "Remove Design?", approveLabel: "Remove", cancelLabel: "Cancel" }}
            onRemove={() => {}}
          />
        </ThemeProvider>
      </AgentProvider>
    );
  }

  const mounted = await render(example());
  const unread = agent.query({ role: "button", name: "Unread" })[0];
  if (!unread) throw new Error("Missing filter Chip");
  expect(unread.state?.selected).toBe(false);
  expect(filterApi.current?.toggle()).toBe("accepted");
  await waitFor(() => {
    expect(agent.query({ role: "button", name: "Unread" })[0]?.state?.selected).toBe(true);
  });
  expect(filterApi.current?.remove()).toBe("unavailable");
  expect(staticApi.current?.toggle()).toBe("unavailable");
  expect(staticApi.current?.remove()).toBe("unavailable");

  const remove = agent.query({ role: "button", name: "Remove Design" })[0];
  const group = agent.query({ role: "group", name: "Design" })[0];
  if (!remove || !group) throw new Error("Missing removable Chip");
  expect(group.actions).toEqual([{ name: "remove", confirm: true }]);
  expect(remove.actions).toEqual([{ name: "remove", confirm: true }]);
  const staleRemove = remove.ref;

  agentId = "tag-b";
  await mounted.rerender(example());
  expect(await agent.act({ steps: [{ ref: staleRemove, action: "remove" }] })).toEqual([
    { status: "stale-ref" },
  ]);
  const rebound = agent.query({ role: "button", name: "Remove Design" })[0];
  if (!rebound) throw new Error("Missing rebound Remove");
  expect(rebound.ref).not.toBe(staleRemove);

  await mounted.rerender(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <Chip.Root label="Unread" selected={false} api={filterApi} />
      </ThemeProvider>
    </AgentProvider>,
  );
  expect(filterApi.current?.toggle()).toBe("unavailable");
  await mounted.unmount();
});
