import { expect, it, render } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { View, registerView } from "nitro-ui-renderer";
import { isValidElement } from "react";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Avatar } from "nitro-blocks/avatar";
import { Button } from "nitro-blocks/button";
import { EmptyState, emptyStatePrimitive } from "nitro-blocks/empty-state";
import { createTestDriver } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";
import { NativeSemanticsView } from "../../../packages/nitro-blocks/src/native/semantics/NativeSemanticsView.nitro";

it("exposes an empty state by its title and keeps both action buttons reachable", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = emptyStatePrimitive.createApi();
  const pressed: string[] = [];

  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <EmptyState.Root
          api={api}
          agentId="inbox"
          title="No messages"
          description="New mail shows up here."
          symbol="tray"
          size="regular"
          primary={<Button.Root label="Compose" onPress={() => { pressed.push("compose"); }} />}
          secondary={<Button.Root label="Refresh" onPress={() => { pressed.push("refresh"); }} />}
        />
      </ThemeProvider>
    </AgentProvider>,
  );

  const entry = agent.query({ role: "text", name: "No messages" })[0];
  const compose = agent.query({ role: "button", name: "Compose" })[0];
  const refresh = agent.query({ role: "button", name: "Refresh" })[0];
  if (!entry || !compose || !refresh) throw new Error("Missing mounted EmptyState actions");
  expect(entry.text).toBe("New mail shows up here.");
  expect(entry.actions).toEqual([]);
  expect(api.current?.getState()).toEqual({ size: "regular" });
  expect(await agent.act({ steps: [{ ref: compose.ref, action: "press" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(await agent.act({ steps: [{ ref: refresh.ref, action: "press" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(pressed).toEqual(["compose", "refresh"]);

  await mounted.rerender(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <EmptyState.Root
          api={api}
          title="No messages"
          primary={<Button.Root label="Compose" onPress={() => {}} />}
          secondary={<Button.Root label="Refresh" onPress={() => {}} />}
        >
          <EmptyState.Title />
          <EmptyState.Actions>
            <EmptyState.Primary />
            <EmptyState.Secondary />
          </EmptyState.Actions>
        </EmptyState.Root>
      </ThemeProvider>
    </AgentProvider>,
  );
  expect(agent.query({ role: "button" }).map(({ name }) => name).sort()).toEqual(["Compose", "Refresh"]);

  await mounted.rerender(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <EmptyState.Root
          api={api}
          title="No messages"
          size="compact"
          primary={<Button.Root label="Compose" onPress={() => {}} />}
          styles={{ secondary: () => { throw new Error("An empty slot should render no view"); } }}
        >
          <EmptyState.Actions>
            <EmptyState.Primary>
              <Button.Root label="Start a thread" onPress={() => {}} />
            </EmptyState.Primary>
            <EmptyState.Secondary />
          </EmptyState.Actions>
        </EmptyState.Root>
      </ThemeProvider>
    </AgentProvider>,
  );
  expect(api.current?.getState()).toEqual({ size: "compact" });
  expect(agent.query({ role: "button" }).map(({ name }) => name)).toEqual(["Start a thread"]);

  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(agent.snapshot()).toEqual([]);
});

it("keeps the title and avatar overflow accessible through their labeled nodes", async () => {
  const labels = new Map<string, NativeSemanticsView>();
  const visuals = new Map<string, NativeSemanticsView>();
  registerView("KitSemantics", ({ label, children }) => {
    const native = new NativeSemanticsView();
    if (label) labels.set(label, native);
    else if (isValidElement<{ children: unknown }>(children) && typeof children.props.children === "string") {
      visuals.set(children.props.children, native);
    }
    return native;
  });

  try {
    const mounted = await render(
      <>
        <EmptyState.Root title="No albums yet"><EmptyState.Title /></EmptyState.Root>
        <Avatar.Group max={2}>
          <View />
          <View />
          <View />
        </Avatar.Group>
      </>,
    );
    expect(labels.get("No albums yet")?.heading).toBe(true);
    expect(labels.get("2 more")?.role).toBe("text");
    if (Platform.OS === "android") {
      expect(visuals.get("No albums yet")?.accessibilityHidden).toBe(true);
      expect(visuals.get("+2")?.accessibilityHidden).toBe(true);
    } else {
      expect(visuals.size).toBe(0);
    }
    await mounted.unmount();
  } finally {
    registerView("KitSemantics", () => new NativeSemanticsView());
  }
});
