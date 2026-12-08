import { useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { createListDataSource, List, View, type ViewRef } from "nitro-ui-renderer";
import { AgentProvider, AgentScope, createAgentRegistry, REDACTED } from "nitroui-kit/agent";
import { Button } from "nitroui-kit/button";
import { ListGroup, ListRow, listRowPrimitive } from "nitroui-kit/list-row";
import type { ActionSource } from "nitroui-kit/core";
import { createTestDriver, createTestRegistry } from "nitroui-kit/testing";
import { ThemeProvider } from "nitroui-kit/theme";

it("presses a row, rebinds the agent ref on recycle, and refuses a disabled choice", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = listRowPrimitive.createApi();
  const sources: ActionSource[] = [];
  const edits: string[] = [];
  const source = createListDataSource<{ row: { title: string } }>();
  source.replaceData([{ type: "row", key: "alpha", data: { title: "Alpha" } }]);

  function example(itemKey: string, title: string, disabled: boolean) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <ThemeProvider scheme="light">
          <List
            dataSource={source}
            layout={{ height: 80 }}
            estimatedItemSize={52}
            renderers={{
              row: ({ item }) => (
                <ListRow.Root
                  itemKey={item.key}
                  label={item.data.title}
                  api={item.key === itemKey ? api : undefined}
                  disabled={disabled}
                  onPress={(details) => {
                    sources.push(details.source);
                  }}
                >
                  <ListRow.Title>{item.data.title}</ListRow.Title>
                  <ListRow.Trailing>
                    <Button.Root
                      label={`Edit ${item.data.title}`}
                      size="sm"
                      variant="ghost"
                      onPress={() => {
                        edits.push(item.data.title);
                      }}
                    />
                  </ListRow.Trailing>
                </ListRow.Root>
              ),
            }}
          />
        </ThemeProvider>
      </AgentProvider>
    );
  }

  const namedButton = (name: string) =>
    agent.query({ role: "button" }).find((entry) => entry.name === name);

  const mounted = await render(example("alpha", "Alpha", false));
  await waitFor(() => {
    if (!namedButton("Alpha") || !namedButton("Edit Alpha")) {
      throw new Error("Missing mounted ListRow");
    }
  });
  const entry = namedButton("Alpha");
  const editAlpha = namedButton("Edit Alpha");
  if (!entry || !editAlpha) throw new Error("Missing mounted ListRow");
  const steps = [{ ref: entry.ref, action: "press" }];
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }]);
  expect(api.current?.press()).toBe("accepted");
  expect(await agent.act({ steps: [{ ref: editAlpha.ref, action: "press" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(edits).toEqual(["Alpha"]);
  expect(sources).toEqual(["agent", "api"]);

  source.replaceData([{ type: "row", key: "beta", data: { title: "Beta" } }]);
  await waitFor(() => {
    if (!namedButton("Beta")) throw new Error("Missing rebound ListRow");
  });
  expect(await agent.act({ steps })).toEqual([{ status: "stale-ref" }]);
  expect(await agent.act({ steps: [{ ref: editAlpha.ref, action: "press" }] })).toEqual([
    { status: "stale-ref" },
  ]);
  expect(sources).toEqual(["agent", "api"]);
  expect(edits).toEqual(["Alpha"]);

  const beta = namedButton("Beta");
  const editBeta = namedButton("Edit Beta");
  if (!beta || !editBeta) throw new Error("Missing rebound Beta row");
  expect(await agent.act({ steps: [{ ref: beta.ref, action: "press" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(await agent.act({ steps: [{ ref: editBeta.ref, action: "press" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(edits).toEqual(["Alpha", "Beta"]);
  expect(sources).toEqual(["agent", "api", "agent"]);

  await mounted.rerender(example("beta", "Beta", true));
  const disabled = namedButton("Beta");
  if (!disabled) throw new Error("Missing disabled ListRow");
  expect(await agent.act({ steps: [{ ref: disabled.ref, action: "press" }] })).toEqual([
    { status: "disabled" },
  ]);
  await mounted.unmount();
  expect(api.current).toBeUndefined();
});

it("resets uncontrolled choice state when a mounted row binds another record", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = listRowPrimitive.createApi();
  const row = (key: string) => (
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <ListRow.Root itemKey={key} label={key} variant="choice" api={api} />
      </ThemeProvider>
    </AgentProvider>
  );
  const mounted = await render(row("First"));
  const first = agent.query({ role: "radio", name: "First" })[0];
  if (!first) throw new Error("Missing mounted choice");
  expect(api.current?.select()).toBe("accepted");
  expect(agent.query({ role: "radio", name: "First" })[0]?.state?.selected).toBe(true);

  await mounted.rerender(row("Second"));
  expect(agent.query({ role: "radio", name: "Second" })[0]?.state?.selected).toBe(false);
  expect(await agent.act({ steps: [{ ref: first.ref, action: "select" }] })).toEqual([
    { status: "stale-ref" },
  ]);
  await mounted.unmount();
});

it("reports a refused controlled selection and sends one callback per request", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = listRowPrimitive.createApi();
  const sources: ActionSource[] = [];
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <ListRow.Root
          itemKey="compact"
          label="Compact"
          variant="choice"
          api={api}
          selected={false}
          onSelect={(details) => {
            sources.push(details.source);
          }}
        />
      </ThemeProvider>
    </AgentProvider>,
  );
  const row = agent.query({ role: "radio", name: "Compact" })[0];
  if (!row) throw new Error("Missing mounted choice");
  expect(api.current?.select()).toBe("requested");
  expect(await agent.act({ steps: [{ ref: row.ref, action: "select" }] })).toEqual([{ status: "refused" }]);
  expect(agent.query({ role: "radio", name: "Compact" })[0]?.state?.selected).toBe(false);
  expect(sources).toEqual(["api", "agent"]);
  await mounted.unmount();
});

it("requires localized confirmation for an agent danger press and preserves the controller press", async () => {
  const prompts: string[] = [];
  const registry = createTestRegistry((prompt) => {
    prompts.push(prompt.message);
    return { approved: Promise.resolve(true), cancel() {} };
  });
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = listRowPrimitive.createApi();
  const calls: ActionSource[] = [];
  const confirm = { message: "Remove record?", approveLabel: "Remove", cancelLabel: "Cancel" };
  const example = (confirmed: boolean) => (
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <ListRow.Root
          itemKey="remove"
          label="Remove record"
          variant="danger"
          confirm={confirmed ? confirm : undefined}
          api={api}
          onPress={({ source }) => calls.push(source)}
        />
      </ThemeProvider>
    </AgentProvider>
  );
  const mounted = await render(example(false));
  const entry = () => agent.query({ name: "Remove record", role: "button" })[0];
  const row = entry();
  if (!row) throw new Error("Missing danger row");
  const steps = [{ ref: row.ref, action: "press" }];
  expect(row.actions).toEqual([]);
  expect(await agent.act({ steps })).toEqual([{ status: "unavailable" }]);
  expect(api.current?.press()).toBe("accepted");
  expect(calls).toEqual(["api"]);
  expect(prompts).toEqual([]);

  await mounted.rerender(example(true));
  expect(entry()?.actions).toEqual([{ name: "press", confirm: true }]);
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }]);
  expect(calls).toEqual(["api", "agent"]);
  expect(prompts).toEqual(["Remove record?"]);
  await mounted.unmount();
});

it("redacts a secret-scoped row name and keeps choice press off the select path", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const choiceApi = listRowPrimitive.createApi();
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <AgentScope id="private" secret>
          <ListRow.Root itemKey="acct" label="Account 4412" onPress={() => {}}>
            <ListRow.Title>Account 4412</ListRow.Title>
          </ListRow.Root>
        </AgentScope>
        <ListRow.Root
          itemKey="choice"
          label="Office"
          variant="choice"
          api={choiceApi}
          onPress={() => {}}
        >
          <ListRow.Title>Office</ListRow.Title>
        </ListRow.Root>
      </ThemeProvider>
    </AgentProvider>,
  );
  expect(JSON.stringify(agent.snapshot())).not.toContain("4412");
  expect(agent.query({ name: "4412" })).toEqual([]);
  expect(agent.query({ role: "button", name: REDACTED })[0]?.name).toBe(REDACTED);
  const choice = agent.query({ role: "radio", name: "Office" })[0];
  if (!choice) throw new Error("Missing choice row");
  expect(choice.actions).toEqual([]);
  expect(choiceApi.current?.select()).toBe("unavailable");
  expect(choiceApi.current?.press()).toBe("accepted");
  await mounted.unmount();
});

it("selects choice rows in an inset-grouped section through the agent and keeps 44 pt rows", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const sources: ActionSource[] = [];
  let section: ViewRef | null = null;

  function Choices() {
    const [size, setSize] = useState("medium");
    return (
      <ListGroup.Root header="Text size" footer="Applies to every screen.">
        {["small", "medium", "large"].map((key) => (
          <ListGroup.Item
            key={key}
            itemKey={key}
            label={key}
            variant="choice"
            selected={size === key}
            onSelect={(details) => {
              sources.push(details.source);
              setSize(key);
            }}
          />
        ))}
      </ListGroup.Root>
    );
  }

  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="dark">
        <View
          ref={(view) => {
            section = view;
          }}
        >
          <Choices />
          <ListGroup.Root>
            <ListGroup.Item itemKey="wifi" label="Wi-Fi" detail="Home" icon="wifi" accessory="chevron" onPress={() => {}} />
          </ListGroup.Root>
        </View>
      </ThemeProvider>
    </AgentProvider>,
  );
  const radios = () => agent.query({ role: "radio" });
  expect(radios().map((entry) => entry.state?.selected)).toEqual([false, true, false]);
  const large = radios()[2];
  if (!large) throw new Error("Missing choice rows");
  expect(await agent.act({ steps: [{ ref: large.ref, action: "select" }] })).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(radios().map((entry) => entry.state?.selected)).toEqual([false, false, true]));
  expect(sources).toEqual(["agent"]);
  const wifi = agent.query({ role: "button", name: "Wi-Fi" })[0];
  expect(wifi?.value).toBe("Home");
  // Header, three 52 pt rows, footer, and a one-row section.
  await waitFor(() => expect(section?.getFrame().height).toBeGreaterThan(52 * 4));
  await mounted.unmount();
});
