import { ExampleSupport } from "app-examplesupport";
import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { View, type ViewRef } from "nitro-ui-renderer";
import { Accordion } from "nitro-blocks/accordion";
import { AgentProvider, AgentScope, createAgentRegistry, REDACTED } from "nitro-blocks/agent";
import { Button } from "nitro-blocks/button";
import { Card, cardPrimitive } from "nitro-blocks/card";
import type { ActionSource } from "nitro-blocks/core";
import { Toolbar } from "nitro-blocks/glass-surface";
import { Tabs } from "nitro-blocks/tabs";
import { createTestDriver } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";

it("keeps a static card read-only and preserves a child action", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <Card.Root variant="default">
          <Card.Header>
            <Card.Title>Weekly summary</Card.Title>
            <Card.Description>Twelve deliveries completed.</Card.Description>
          </Card.Header>
          <Card.Body>Next pickup at 9:00.</Card.Body>
          <Card.Footer>
            <Button.Root label="Preview" onPress={() => {}} />
          </Card.Footer>
        </Card.Root>
      </ThemeProvider>
    </AgentProvider>,
  );
  expect(agent.snapshot().map((entry) => entry.component)).toEqual(["Button"]);
  const preview = agent.query({ role: "button", name: "Preview" })[0];
  if (!preview) throw new Error("Missing card Button");
  expect(await agent.act({ steps: [{ ref: preview.ref, action: "press" }] })).toEqual([{ status: "accepted" }]);
  await mounted.unmount();
  expect(await agent.act({ steps: [{ ref: preview.ref, action: "press" }] })).toEqual([{ status: "stale-ref" }]);
});

it("presses a pressable card through one controller and refuses when disabled", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = cardPrimitive.createApi();
  const sources: ActionSource[] = [];
  let frame: ViewRef | null = null;
  const example = (disabled: boolean) => (
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="dark">
        <View
          ref={(view) => {
            frame = view;
          }}
        >
          <Card.Root
            variant="secondary"
            label="Open route"
            title="Route 14"
            description="Six stops"
            api={api}
            disabled={disabled}
            onPress={(details) => {
              sources.push(details.source);
            }}
          />
        </View>
      </ThemeProvider>
    </AgentProvider>
  );
  const mounted = await render(example(false));
  const card = agent.query({ role: "button", name: "Open route" })[0];
  if (!card) throw new Error("Missing pressable Card");
  expect(card.component).toBe("Card");
  expect(await agent.act({ steps: [{ ref: card.ref, action: "press" }] })).toEqual([{ status: "accepted" }]);
  expect(api.current?.press()).toBe("accepted");
  expect(sources).toEqual(["agent", "api"]);
  await waitFor(() => expect(frame?.getFrame().height).toBeGreaterThanOrEqual(44));

  await mounted.rerender(example(true));
  expect(api.current?.press()).toBe("disabled");
  expect(await agent.act({ steps: [{ ref: card.ref, action: "press" }] })).toEqual([{ status: "disabled" }]);
  expect(sources).toEqual(["agent", "api"]);
  await mounted.unmount();
  expect(api.current).toBeUndefined();
});

it("draws a glass card with the opaque fallback when transparency is reduced", async () => {
  let frame: ViewRef | null = null;
  const mounted = await render(
    <ThemeProvider scheme="light" reducedTransparency>
      <View
        ref={(view) => {
          frame = view;
        }}
      >
        <Card.Root variant="glass" title="Now playing" description="Episode 12" />
      </View>
    </ThemeProvider>,
  );
  await waitFor(() => expect(frame?.getFrame().height).toBeGreaterThan(40));
  await mounted.unmount();
});

const iosIt = Platform.OS === "ios" ? it : it.skip;

iosIt("routes a hit on the title to the card and keeps a compact button at least 44 pt high", async () => {
  const support = new ExampleSupport();
  const frames: { title?: ViewRef; compact?: ViewRef } = {};
  const presses: ActionSource[] = [];
  const mounted = await render(
    <ThemeProvider scheme="light">
      <View>
        <Card.Root label="Open titled card" onPress={({ source }) => presses.push(source)}>
          <Card.Header>
            <View ref={(view) => { frames.title = view ?? undefined; }}>
              <Card.Title>Shipping summary</Card.Title>
            </View>
          </Card.Header>
        </Card.Root>
        <View ref={(view) => { frames.compact = view ?? undefined; }}>
          <Card.Root
            size="sm"
            label="Open compact card"
            styles={{ root: () => ({ layout: { minHeight: 0, padding: 0 } }) }}
            onPress={({ source }) => presses.push(source)}
          />
        </View>
      </View>
    </ThemeProvider>,
  );
  await waitFor(() => expect(frames.compact?.getFrame().height).toBeGreaterThanOrEqual(44));
  const title = frames.title?.getFrameInWindow();
  const compact = frames.compact?.getFrameInWindow();
  if (!title || !compact) throw new Error("Missing mounted cards");
  expect(support.pressAt(title.x + 12, title.y + title.height / 2)).toBe(true);
  expect(support.pressAt(compact.x + 12, compact.y + 42)).toBe(true);
  expect(presses).toEqual(["user", "user"]);
  await mounted.unmount();
});

it("redacts names for private cards, toolbar actions, accordion and tabs", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <View>
          <AgentScope id="private" secret>
            <Card.Root label="Private card" onPress={() => {}} />
            <Toolbar.Root>
              <Toolbar.Action label="Private toolbar action" onPress={() => {}} />
            </Toolbar.Root>
            <Accordion.Root label="Private accordion">
              <Accordion.Item itemKey="one"><Accordion.Trigger>Private item</Accordion.Trigger></Accordion.Item>
            </Accordion.Root>
            <Tabs.Root label="Private tabs" items={[{ key: "two", label: "Private tab" }]} />
          </AgentScope>
          <Card.Root label="Public card" onPress={() => {}} />
        </View>
      </ThemeProvider>
    </AgentProvider>,
  );
  const scoped = agent.query({ within: "private" });
  expect(scoped.map(({ component }) => component).sort()).toEqual(
    ["Accordion", "AccordionItem", "Card", "Tabs", "Tabs", "ToolbarAction"],
  );
  expect(scoped.filter(({ name }) => name === REDACTED)).toHaveLength(6);
  expect(JSON.stringify(agent.snapshot())).not.toContain("Private");
  expect(agent.query({ name: "Private" })).toEqual([]);
  expect(agent.query({ text: "Private" })).toEqual([]);
  expect(agent.query({ name: "Public card" })).toHaveLength(1);
  await mounted.unmount();
});
