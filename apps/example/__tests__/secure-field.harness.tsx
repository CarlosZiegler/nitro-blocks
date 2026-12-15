import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, REDACTED, createAgentRegistry } from "nitro-blocks/agent";
import { SecureField, secureFieldPrimitive } from "nitro-blocks/secure-field";
import { createTestDriver } from "nitro-blocks/testing";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";

it("mounts a native secure editor and exposes only redacted focus to the agent", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = secureFieldPrimitive.createApi();
  let edits = 0;

  function example(value: string, disabled: boolean) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <SecureField.Root
          label="Password"
          value={value}
          disabled={disabled}
          api={api}
          onValueChange={() => {
            edits += 1;
          }}
        >
          <SecureField.Label />
          <SecureField.Editor />
        </SecureField.Root>
      </AgentProvider>
    );
  }

  const mounted = await render(example("sample-value", false));
  const field = agent.query({ role: "textbox", name: "Password" })[0];
  if (!field) throw new Error("Missing mounted SecureField");
  const steps = [{ ref: field.ref, action: "focus" }];
  expect(field.value).toBe(REDACTED);
  expect(field.actions).toEqual([{ name: "focus", confirm: false }]);
  expect(agent.query({ text: "sample-value" })).toEqual([]);
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }]);
  await mounted.rerender(example("updated-sample", true));
  expect(edits).toBe(0);
  expect(await agent.act({ steps })).toEqual([{ status: "disabled" }]);
  expect(api.current?.focus()).toBe("disabled");
  await mounted.unmount();
  expect(await agent.act({ steps })).toEqual([{ status: "stale-ref" }]);
});

it("keeps a secret and its error out of the registry through errors, refusal and rebinding", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = secureFieldPrimitive.createApi();
  const submitted: string[] = [];

  function example(agentId: string, error?: string) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <SecureField.Root
          label="New password"
          passwordKind="new-password"
          passwordRules="minlength: 8;"
          hint="Use at least 8 characters."
          error={error}
          value="sample-value"
          api={api}
          agentId={agentId}
          onValueChange={(_, details) => details.preventDefault()}
          onSubmit={(_, details) => {
            submitted.push(details.source);
          }}
        />
      </AgentProvider>
    );
  }

  const mounted = await render(example("first"));
  const entry = agent.query({ role: "textbox", name: "New password" })[0];
  if (!entry) throw new Error("Missing mounted SecureField");
  expect(entry.value).toBe(REDACTED);
  expect(entry.text).toBeUndefined();
  expect(entry.actions).toEqual([{ name: "focus", confirm: false }]);
  for (const name of ["setValue", "clear", "submit"]) {
    expect(await agent.act({ steps: [{ ref: entry.ref, action: name, args: "guess" }] })).toEqual([
      { status: "unavailable" },
    ]);
  }

  await mounted.rerender(example("first", "sample-value is too common"));
  expect(agent.query({ text: "sample-value" })).toEqual([]);
  expect(agent.query({ name: "New password" })[0]?.text).toBeUndefined();
  expect(api.current?.focus()).toBe("accepted");
  expect(api.current?.blur()).toBe("accepted");

  await mounted.rerender(example("second"));
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "focus" }] })).toEqual([
    { status: "stale-ref" },
  ]);
  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(submitted).toEqual([]);
});

it("speaks the error its part shows and still keeps it from the agent", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const probe = new EditorProbe();
  const api = secureFieldPrimitive.createApi();
  await render(
    <AgentProvider registry={registry} route="catalog">
      <SecureField.Root label="Password" api={api} defaultValue="test-only-secret">
        <SecureField.Label />
        <SecureField.Editor />
        <SecureField.Error>Wrong password</SecureField.Error>
      </SecureField.Root>
    </AgentProvider>,
  );
  expect(api.current?.focus()).toBe("accepted");
  await waitFor(() => expect(probe.read().hint).toBe("Wrong password"));
  expect(probe.read()).toMatchObject({ text: "", caret: 0 });
  expect(agent.query({ name: "Password" })[0]?.text).toBeUndefined();
});
