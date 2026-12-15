import { useEffect, useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Text, View, type ViewRef } from "nitro-ui-renderer";
import { Accordion, accordionPrimitive, type AccordionValue } from "nitro-blocks/accordion";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Button } from "nitro-blocks/button";
import type { ActionSource } from "nitro-blocks/core";
import { createTestDriver } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";

function Items() {
  return (
    <>
      <Accordion.Item itemKey="shipping">
        <Accordion.Trigger description="Arrives Friday">Shipping</Accordion.Trigger>
        <Accordion.Content>
          <Text>Two to four business days.</Text>
          <Button.Root label="Track parcel" onPress={() => {}} />
        </Accordion.Content>
      </Accordion.Item>
      <Accordion.Item itemKey="returns">
        <Accordion.Trigger>Returns</Accordion.Trigger>
        <Accordion.Content>
          <Text>Thirty days, free label.</Text>
        </Accordion.Content>
      </Accordion.Item>
      <Accordion.Item itemKey="gift" disabled>
        <Accordion.Trigger>Gift wrapping</Accordion.Trigger>
        <Accordion.Content>{null}</Accordion.Content>
      </Accordion.Item>
    </>
  );
}

it("expands one item at a time through the agent and moves the content below it", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = accordionPrimitive.createApi();
  const refs: { below: ViewRef | null } = { below: null };
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <View>
          <Accordion.Root label="Order details" variant="surface" api={api}>
            <Items />
          </Accordion.Root>
          <View
            ref={(view) => {
              refs.below = view;
            }}
            layout={{ height: 10 }}
          />
        </View>
      </ThemeProvider>
    </AgentProvider>,
  );
  const item = (name: string) => agent.query({ role: "button", name })[0];
  const shipping = item("Shipping");
  const returns = item("Returns");
  if (!shipping || !returns) throw new Error("Missing accordion triggers");
  expect(shipping.component).toBe("AccordionItem");
  expect(shipping.value).toBe("collapsed");
  // Collapsed content is out of the agent snapshot.
  expect(agent.query({ role: "button", name: "Track parcel" })).toHaveLength(0);
  await waitFor(() => expect(refs.below?.getFrame().y).toBeGreaterThan(0));
  const closedY = refs.below?.getFrame().y ?? 0;

  expect(await agent.act({ steps: [{ ref: shipping.ref, action: "toggle" }] })).toEqual([{ status: "accepted" }]);
  await waitFor(() => {
    expect(item("Shipping")?.value).toBe("expanded");
    expect(agent.query({ role: "button", name: "Track parcel" })).toHaveLength(1);
    expect(refs.below?.getFrame().y).toBeGreaterThan(closedY + 20);
  });

  // Single mode: opening another item closes the first.
  expect(await agent.act({ steps: [{ ref: returns.ref, action: "expand" }] })).toEqual([{ status: "accepted" }]);
  await waitFor(() => {
    expect(item("Shipping")?.value).toBe("collapsed");
    expect(item("Returns")?.value).toBe("expanded");
    expect(agent.query({ role: "button", name: "Track parcel" })).toHaveLength(0);
  });

  expect(api.current?.collapse("returns")).toBe("accepted");
  await waitFor(() => expect(refs.below?.getFrame().y).toBe(closedY));
  expect(api.current?.expand("gift")).toBe("disabled");
  expect(api.current?.toggle("missing")).toBe("unavailable");
  const group = agent.query({ role: "group", name: "Order details" })[0];
  expect(group?.options?.map((option) => option.key)).toEqual(["shipping", "returns", "gift"]);
  await mounted.unmount();
  expect(api.current).toBeUndefined();
});

it("settles agent changes with a controlled owner in multiple mode", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const sources: ActionSource[] = [];
  let latest: AccordionValue = [];

  function Owner() {
    const [value, setValue] = useState<AccordionValue>(["shipping"]);
    latest = value;
    return (
      <Accordion.Root
        label="Order details"
        selectionMode="multiple"
        value={value}
        onValueChange={(next, details) => {
          sources.push(details.source);
          setValue(next);
        }}
      >
        <Items />
      </Accordion.Root>
    );
  }

  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="dark">
        <Owner />
      </ThemeProvider>
    </AgentProvider>,
  );
  const group = agent.query({ role: "group", name: "Order details" })[0];
  if (!group) throw new Error("Missing accordion group");
  expect(group.value).toBe("shipping");
  expect(await agent.act({ steps: [{ ref: group.ref, action: "expand", args: "returns" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(latest).toEqual(["shipping", "returns"]);
  expect(await agent.act({ steps: [{ ref: group.ref, action: "toggle", args: "shipping" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(latest).toEqual(["returns"]);
  expect(await agent.act({ steps: [{ ref: group.ref, action: "expand", args: "gift" }] })).toEqual([
    { status: "disabled" },
  ]);
  expect(sources).toEqual(["agent", "agent"]);
  await mounted.unmount();
});

it("refuses a controlled expansion until the owner renders the requested key", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = accordionPrimitive.createApi();
  const changes: ActionSource[] = [];

  const example = (prevent: boolean) => (
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light" reducedMotion>
        <Accordion.Root
          label="Order details"
          api={api}
          value={[]}
          onValueChange={(_, details) => {
            changes.push(details.source);
            if (prevent) details.preventDefault();
          }}
        >
          <Accordion.Item itemKey="shipping">
            <Accordion.Trigger>Shipping</Accordion.Trigger>
          </Accordion.Item>
        </Accordion.Root>
      </ThemeProvider>
    </AgentProvider>
  );
  const mounted = await render(example(false));
  const group = agent.query({ role: "group", name: "Order details" })[0];
  if (!group) throw new Error("Missing accordion group");
  expect(api.current?.expand("shipping")).toBe("requested");
  expect(await agent.act({ steps: [{ ref: group.ref, action: "expand", args: "shipping" }] })).toEqual([
    { status: "refused" },
  ]);
  await mounted.rerender(example(true));
  expect(api.current?.expand("shipping")).toBe("refused");
  expect(agent.query({ role: "button", name: "Shipping" })[0]?.value).toBe("collapsed");
  expect(changes).toEqual(["api", "agent", "api"]);
  await mounted.unmount();
});

it("mounts the body on first expansion and preserves the same instance while closed", async () => {
  const api = accordionPrimitive.createApi();
  const lifecycle: string[] = [];
  function Body() {
    useEffect(() => {
      lifecycle.push("mount");
      return () => { lifecycle.push("unmount"); };
    }, []);
    return <Text>Shipping notes</Text>;
  }
  const example = () => (
    <ThemeProvider scheme="light" reducedMotion>
      <Accordion.Root label="Order details" api={api}>
        <Accordion.Item itemKey="shipping">
          <Accordion.Trigger>Shipping</Accordion.Trigger>
          <Accordion.Content><Body /></Accordion.Content>
        </Accordion.Item>
      </Accordion.Root>
    </ThemeProvider>
  );
  const mounted = await render(example());
  expect(lifecycle).toEqual([]);
  expect(api.current?.expand("shipping")).toBe("accepted");
  await waitFor(() => expect(lifecycle).toEqual(["mount"]));
  expect(api.current?.collapse("shipping")).toBe("accepted");
  await mounted.rerender(example());
  expect(lifecycle).toEqual(["mount"]);
  expect(api.current?.expand("shipping")).toBe("accepted");
  expect(lifecycle).toEqual(["mount"]);
  await mounted.unmount();
  expect(lifecycle).toEqual(["mount", "unmount"]);
});
