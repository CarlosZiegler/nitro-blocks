import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import { createTestDriver } from "nitro-blocks/testing";
import { TextArea, textAreaPrimitive } from "nitro-blocks/text-area";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";

it("edits a native multiline editor through the agent and the controller, then expires its refs", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = textAreaPrimitive.createApi();
  const changes: [string, ActionSource][] = [];

  function example(agentId: string, disabled: boolean) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <TextArea.Root
          label="Notes"
          hint="Shared with your team."
          resize="growing"
          minRows={2}
          maxRows={5}
          maxLength={40}
          counterLabel={(count, limit) => `${count} of ${limit} characters`}
          api={api}
          agentId={agentId}
          disabled={disabled}
          onValueChange={(value, details) => {
            changes.push([value, details.source]);
          }}
        />
      </AgentProvider>
    );
  }
  const area = () => agent.query({ role: "textbox", name: "Notes" })[0];

  const mounted = await render(example("first", false));
  const entry = area();
  if (!entry) throw new Error("Missing mounted TextArea");
  expect(entry.component).toBe("TextArea");
  expect(entry.actions.map((action) => action.name)).toEqual(["focus", "setValue", "clear"]);

  const set = (args: unknown) => ({ steps: [{ ref: entry.ref, action: "setValue", args }] });
  expect(await agent.act(set("First line\nSecond line"))).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(area()?.value).toBe("First line\nSecond line"));
  expect(await agent.act(set("x".repeat(41)))).toEqual([{ status: "refused" }]);
  expect(await agent.act(set(["a"]))).toEqual([{ status: "invalid-arguments" }]);
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "submit" }] })).toEqual([
    { status: "unavailable" },
  ]);
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "focus" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(api.current?.setValue("x".repeat(40))).toBe("accepted");
  expect(api.current?.clear()).toBe("accepted");
  await waitFor(() => expect(area()?.value).toBe(""));
  expect(changes.map(([, source]) => source)).toEqual(["agent", "api", "api"]);

  await mounted.rerender(example("first", true));
  expect(await agent.act(set("blocked"))).toEqual([{ status: "disabled" }]);
  expect(api.current?.focus()).toBe("disabled");

  await mounted.rerender(example("second", false));
  expect(await agent.act(set("stale"))).toEqual([{ status: "stale-ref" }]);

  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(agent.query({ role: "textbox" })).toEqual([]);
});

it("reports what a controlled owner decided for a multiline value", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  let accepts = false;
  let value = "Draft";
  let rerender: (() => Promise<void>) | undefined;

  function example() {
    return (
      <AgentProvider registry={registry} route="catalog">
        <TextArea.Root
          label="Summary"
          value={value}
          maxLength={20}
          onValueChange={(next) => {
            if (!accepts) return;
            value = next;
            void rerender?.();
          }}
        >
          <TextArea.Label />
          <TextArea.Editor />
          <TextArea.Counter />
        </TextArea.Root>
      </AgentProvider>
    );
  }

  const mounted = await render(example());
  rerender = () => mounted.rerender(example());
  const entry = agent.query({ role: "textbox", name: "Summary" })[0];
  if (!entry) throw new Error("Missing mounted TextArea");
  const set = (args: unknown) => ({ steps: [{ ref: entry.ref, action: "setValue", args }] });
  expect(await agent.act(set("Ignored"))).toEqual([{ status: "refused" }]);
  expect(agent.query({ name: "Summary" })[0]?.value).toBe("Draft");
  accepts = true;
  expect(await agent.act(set("Final\ntext"))).toEqual([{ status: "accepted" }]);
  expect(agent.query({ name: "Summary" })[0]?.value).toBe("Final\ntext");
});

it("keeps input-method text when the area renders again during composition", async () => {
  const probe = new EditorProbe();
  const api = textAreaPrimitive.createApi();
  const changes: string[] = [];
  const example = (hint: string) => (
    <TextArea.Root
      label="Notes"
      hint={hint}
      api={api}
      onValueChange={(value) => {
        changes.push(value);
      }}
    />
  );

  const mounted = await render(example("Shared with your team."));
  expect(api.current?.focus()).toBe("accepted");
  expect(probe.type("a")).toBe(true);
  expect(probe.compose("\u304b")).toBe(true);
  expect(changes).toEqual(["a"]);
  await mounted.rerender(example("Only you see this."));
  expect(probe.commit()).toBe(true);
  expect(probe.read()).toMatchObject({ text: "a\u304b", caret: 2, composing: false });
  await waitFor(() => expect(changes).toEqual(["a", "a\u304b"]));
  await mounted.rerender(example("Shared with your team."));
  expect(probe.read()).toMatchObject({ text: "a\u304b", caret: 2 });
});

it("keeps provisional text when the area loses focus", async () => {
  const probe = new EditorProbe();
  const api = textAreaPrimitive.createApi();
  const changes: string[] = [];
  await render(
    <TextArea.Root
      label="Notes"
      api={api}
      onValueChange={(value) => {
        changes.push(value);
      }}
    />,
  );
  expect(api.current?.focus()).toBe("accepted");
  expect(probe.type("Hi ")).toBe(true);
  expect(probe.compose("\u304b\u306a")).toBe(true);
  expect(api.current?.blur()).toBe("accepted");
  await waitFor(() => expect(changes).toEqual(["Hi ", "Hi \u304b\u306a"]));
  expect(probe.read()).toMatchObject({ text: "Hi \u304b\u306a", composing: false });
});

it("speaks the count on screen when no spoken form is given, and the error a part shows", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const probe = new EditorProbe();
  const api = textAreaPrimitive.createApi();
  const example = (maxLength: number | undefined, counter?: string) => (
    <AgentProvider registry={registry} route="catalog">
      <TextArea.Root label="Summary" defaultValue="Draft" maxLength={maxLength} api={api}>
        <TextArea.Label />
        <TextArea.Editor />
        <TextArea.Error>Add a summary</TextArea.Error>
        <TextArea.Counter>{counter}</TextArea.Counter>
      </TextArea.Root>
    </AgentProvider>
  );

  const mounted = await render(example(20));
  expect(api.current?.focus()).toBe("accepted");
  await waitFor(() => expect(probe.read().hint).toBe("Add a summary 5/20"));
  expect(agent.query({ name: "Summary" })[0]?.text).toBe("Add a summary");
  await mounted.rerender(example(20, "15 left"));
  await waitFor(() => expect(probe.read().hint).toBe("Add a summary 15 left"));
  await mounted.rerender(example(undefined));
  await waitFor(() => expect(probe.read().hint).toBe("Add a summary 5"));
});
