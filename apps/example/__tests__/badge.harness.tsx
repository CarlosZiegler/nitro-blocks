import { expect, it, render } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Badge, badgePrimitive } from "nitro-blocks/badge";
import { createTestDriver } from "nitro-blocks/testing";

it("exposes full badge count and status as read-only context and hides decorative badges", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = badgePrimitive.createApi();

  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <Badge.Root
        count={128}
        maxCount={99}
        accessibilityLabel="128 unread messages"
        intent="danger"
        variant="soft"
        size="md"
        dot
        api={api}
      />
      <Badge.Root count={128} maxCount={99} intent="warning" variant="solid" size="sm" />
      <Badge.Root label="Online" intent="success" variant="outline" size="sm" dot />
      <Badge.Root label="Hidden" decorative />
    </AgentProvider>,
  );

  const entries = agent.snapshot();
  expect(entries).toHaveLength(3);
  const unread = agent.query({ role: "status", name: "128 unread messages" })[0];
  const defaultCapped = agent.query({ role: "status", name: "128" }).find((item) => item.name === "128");
  const online = agent.query({ role: "status", name: "Online" })[0];
  if (!unread || !defaultCapped || !online) throw new Error("Missing mounted Badges");

  expect(unread.value).toBe(128);
  expect(unread.text).toBe("99+");
  expect(unread.actions).toEqual([]);
  expect(defaultCapped.value).toBe(128);
  expect(defaultCapped.text).toBe("99+");
  expect(defaultCapped.actions).toEqual([]);
  expect(api.current?.getState()).toMatchObject({
    displayLabel: "99+",
    spokenLabel: "128 unread messages",
    count: 128,
    hasDot: true,
  });

  expect(online.value).toBe("Online");
  expect(online.actions).toEqual([]);

  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(agent.snapshot()).toEqual([]);
});

it("reports the normalized count to both the controller and agent after rerenders", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = badgePrimitive.createApi();

  function example(count: number) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <Badge.Root count={count} api={api} />
      </AgentProvider>
    );
  }

  const mounted = await render(example(-5));
  expect(api.current?.getState()).toMatchObject({ count: 0, displayLabel: "0", spokenLabel: "0" });
  expect(agent.snapshot()[0]).toMatchObject({ value: 0, text: "0", name: "0" });

  await mounted.rerender(example(7.9));
  expect(api.current?.getState()).toMatchObject({ count: 7, displayLabel: "7", spokenLabel: "7" });
  expect(agent.snapshot()[0]).toMatchObject({ value: 7, text: "7", name: "7" });

  await mounted.rerender(example(Infinity));
  expect(api.current?.getState()).toMatchObject({ count: 0, displayLabel: "0", spokenLabel: "0" });
  expect(agent.snapshot()[0]).toMatchObject({ value: 0, text: "0", name: "0" });
  await mounted.unmount();
});
