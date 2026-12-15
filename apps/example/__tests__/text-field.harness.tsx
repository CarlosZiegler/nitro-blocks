import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import { createTestDriver } from "nitro-blocks/testing";
import { TextField, textFieldPrimitive } from "nitro-blocks/text-field";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";

function mountRegistry() {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  return { registry, agent: createTestDriver(registry) };
}

it("edits a native text editor through the agent and the controller, then expires its refs", async () => {
  const { registry, agent } = mountRegistry();
  const api = textFieldPrimitive.createApi();
  const changes: [string, ActionSource][] = [];

  function example(agentId: string, disabled: boolean) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <TextField.Root
          label="Email"
          hint="Used for sign-in."
          keyboard="email"
          contentType="username"
          autocapitalize="none"
          clearLabel="Clear email"
          maxLength={24}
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
  const field = () => agent.query({ role: "textbox", name: "Email" })[0];

  const mounted = await render(example("first", false));
  const entry = field();
  if (!entry) throw new Error("Missing mounted TextField");
  expect(entry.value).toBe("");
  expect(entry.text).toBe("Used for sign-in.");
  expect(entry.actions.map((action) => action.name)).toEqual(["focus", "setValue", "clear"]);

  const set = (args: unknown) => ({ steps: [{ ref: entry.ref, action: "setValue", args }] });
  expect(await agent.act(set("ada@example.com"))).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(field()?.value).toBe("ada@example.com"));
  expect(await agent.act(set(42))).toEqual([{ status: "invalid-arguments" }]);
  expect(await agent.act(set("two\nlines"))).toEqual([{ status: "refused" }]);
  expect(await agent.act(set("a-value-longer-than-the-limit"))).toEqual([{ status: "refused" }]);
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "focus" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "submit" }] })).toEqual([
    { status: "unavailable" },
  ]);
  expect(api.current?.clear()).toBe("accepted");
  await waitFor(() => expect(field()?.value).toBe(""));
  expect(changes).toEqual([
    ["ada@example.com", "agent"],
    ["", "api"],
  ]);

  await mounted.rerender(example("first", true));
  expect(await agent.act(set("blocked"))).toEqual([{ status: "disabled" }]);
  expect(api.current?.focus()).toBe("disabled");

  await mounted.rerender(example("second", false));
  expect(await agent.act(set("stale"))).toEqual([{ status: "stale-ref" }]);
  expect(field()?.ref).not.toBe(entry.ref);

  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(agent.query({ role: "textbox" })).toEqual([]);
  expect(changes).toHaveLength(2);
});

it("reports what a controlled owner decided and submits the committed value once", async () => {
  const { registry, agent } = mountRegistry();
  const submitted: [string, ActionSource][] = [];
  let accepts = false;
  let value = "draft";
  let rerender: (() => Promise<void>) | undefined;

  function example() {
    return (
      <AgentProvider registry={registry} route="catalog">
        <TextField.Root
          label="Title"
          value={value}
          returnKey="done"
          onValueChange={(next) => {
            if (!accepts) return;
            value = next;
            void rerender?.();
          }}
          onSubmit={(text, details) => {
            submitted.push([text, details.source]);
          }}
        >
          <TextField.Label />
          <TextField.Editor>
            <TextField.Clear label="Clear title" />
          </TextField.Editor>
        </TextField.Root>
      </AgentProvider>
    );
  }

  const mounted = await render(example());
  rerender = () => mounted.rerender(example());
  const entry = agent.query({ role: "textbox", name: "Title" })[0];
  if (!entry) throw new Error("Missing mounted TextField");
  expect(entry.actions.map((action) => action.name)).toEqual([
    "focus",
    "setValue",
    "clear",
    "submit",
  ]);
  const step = (action: string, args?: unknown) => ({ steps: [{ ref: entry.ref, action, args }] });

  expect(await agent.act(step("setValue", "ignored"))).toEqual([{ status: "refused" }]);
  expect(agent.query({ name: "Title" })[0]?.value).toBe("draft");
  accepts = true;
  expect(await agent.act(step("setValue", "final"))).toEqual([{ status: "accepted" }]);
  expect(agent.query({ name: "Title" })[0]?.value).toBe("final");
  expect(await agent.act(step("submit"))).toEqual([{ status: "accepted" }]);
  expect(await agent.act(step("clear"))).toEqual([{ status: "accepted" }]);
  expect(value).toBe("");
  expect(submitted).toEqual([["final", "agent"]]);
});

it("keeps input-method text and the caret when the field renders again during composition", async () => {
  const probe = new EditorProbe();
  const api = textFieldPrimitive.createApi();
  const changes: string[] = [];
  const example = (hint: string) => (
    <TextField.Root
      label="City"
      hint={hint}
      api={api}
      onValueChange={(value) => {
        changes.push(value);
      }}
    />
  );

  const mounted = await render(example("Where you live."));
  expect(api.current?.focus()).toBe("accepted");
  expect(probe.type("a")).toBe(true);
  expect(probe.compose("\u304b")).toBe(true);
  // Provisional text stays native until the person confirms it.
  expect(changes).toEqual(["a"]);

  await mounted.rerender(example("Where you work."));
  expect(probe.read()).toMatchObject({ text: "a\u304b", composing: true });
  expect(probe.commit()).toBe(true);
  // The confirmed text is there at once, not after a round trip through the stale value.
  expect(probe.read()).toMatchObject({ text: "a\u304b", caret: 2, composing: false });
  await waitFor(() => expect(changes).toEqual(["a", "a\u304b"]));

  await mounted.rerender(example("Where you live."));
  expect(probe.read()).toMatchObject({ text: "a\u304b", caret: 2 });
  expect(probe.type("b")).toBe(true);
  await waitFor(() => expect(changes).toEqual(["a", "a\u304b", "a\u304bb"]));
});

it("returns to the owner's value after a composition the owner refuses", async () => {
  const { registry, agent } = mountRegistry();
  const probe = new EditorProbe();
  const api = textFieldPrimitive.createApi();
  const requested: string[] = [];
  const example = (value: string) => (
    <AgentProvider registry={registry} route="catalog">
      <TextField.Root
        label="Code"
        value={value}
        api={api}
        onValueChange={(next) => {
          requested.push(next);
        }}
      />
    </AgentProvider>
  );

  const mounted = await render(example("a"));
  expect(api.current?.focus()).toBe("accepted");
  expect(probe.compose("\u304b")).toBe(true);
  // The owner changes the value while the person is still composing.
  await mounted.rerender(example("x"));
  expect(probe.read()).toMatchObject({ composing: true });
  expect(probe.commit()).toBe(true);
  expect(probe.read()).toMatchObject({ text: "a\u304b", caret: 2, composing: false });
  await waitFor(() => expect(requested).toEqual(["a\u304b"]));
  await waitFor(() => expect(probe.read()).toMatchObject({ text: "x", composing: false }));
  expect(agent.query({ name: "Code" })[0]?.value).toBe("x");
});

it("keeps provisional text when the field loses focus", async () => {
  const probe = new EditorProbe();
  const api = textFieldPrimitive.createApi();
  const changes: string[] = [];
  await render(
    <TextField.Root
      label="City"
      api={api}
      onValueChange={(value) => {
        changes.push(value);
      }}
    />,
  );
  expect(api.current?.focus()).toBe("accepted");
  expect(probe.compose("\u304b\u306a")).toBe(true);
  expect(api.current?.blur()).toBe("accepted");
  await waitFor(() => expect(changes).toEqual(["\u304b\u306a"]));
  expect(probe.read()).toMatchObject({ text: "\u304b\u306a", composing: false });
});

it("keeps a full touch target inside the compact field's outline", async () => {
  const probe = new EditorProbe();
  const api = textFieldPrimitive.createApi();
  await render(<TextField.Root label="City" variant="outline" size="sm" api={api} />);

  expect(api.current?.focus()).toBe("accepted");
  expect(probe.read().height).toBeGreaterThanOrEqual(44);
});

it("speaks the hint and error its parts show, to assistive technology and the agent", async () => {
  const { registry, agent } = mountRegistry();
  const probe = new EditorProbe();
  const api = textFieldPrimitive.createApi();
  const example = (invalid: boolean) => (
    <AgentProvider registry={registry} route="catalog">
      <TextField.Root label="Email" api={api}>
        <TextField.Label />
        <TextField.Editor />
        <TextField.Hint>We never share it.</TextField.Hint>
        <TextField.Error>{invalid ? "Enter a valid email" : undefined}</TextField.Error>
      </TextField.Root>
    </AgentProvider>
  );
  const field = () => agent.query({ role: "textbox", name: "Email" })[0];

  const mounted = await render(example(true));
  expect(api.current?.focus()).toBe("accepted");
  await waitFor(() => expect(field()?.text).toBe("Enter a valid email"));
  expect(probe.read().hint).toBe("Enter a valid email We never share it.");

  await mounted.rerender(example(false));
  await waitFor(() => expect(field()?.text).toBe("We never share it."));
  expect(probe.read().hint).toBe("We never share it.");
});
