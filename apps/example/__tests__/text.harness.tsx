import { expect, it, render, waitFor } from "nitro-ui-harness";
import { View, type ViewRef } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { createTestDriver } from "nitro-blocks/testing";
import { Text } from "nitro-blocks/text";
import { ThemeProvider } from "nitro-blocks/theme";

const long =
  "Deliveries for the north district are grouped by street, then by time window, so the driver can plan the whole route before leaving the depot.";

it("sizes each step of the type scale and truncates at the line limit", async () => {
  const frames: Record<string, ViewRef | null> = {};
  const capture = (key: string) => (view: ViewRef | null) => {
    frames[key] = view;
  };
  const mounted = await render(
    <ThemeProvider scheme="light">
      <View layout={{ width: 280, gap: 4 }}>
        <View ref={capture("largeTitle")}>
          <Text variant="largeTitle">Route</Text>
        </View>
        <View ref={capture("caption")}>
          <Text variant="caption2" color="muted">
            Route
          </Text>
        </View>
        <View ref={capture("one")}>
          <Text numberOfLines={1}>{long}</Text>
        </View>
        <View ref={capture("two")}>
          <Text numberOfLines={2} weight="bold" align="center">
            {long}
          </Text>
        </View>
      </View>
    </ThemeProvider>,
  );
  await waitFor(() => {
    const large = frames.largeTitle?.getFrame().height ?? 0;
    const caption = frames.caption?.getFrame().height ?? 0;
    const one = frames.one?.getFrame().height ?? 0;
    const two = frames.two?.getFrame().height ?? 0;
    expect(large).toBeGreaterThan(caption);
    expect(one).toBeGreaterThan(0);
    expect(two).toBeGreaterThan(one * 1.5);
    expect(two).toBeLessThan(one * 2.5);
  });
  await mounted.unmount();
});

it("is read-only for the agent, headings included", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="dark">
        <Text variant="title2" heading>
          Route details
        </Text>
        <Text color="danger">Two stops are late.</Text>
      </ThemeProvider>
    </AgentProvider>,
  );
  expect(agent.snapshot()).toEqual([]);
  await mounted.unmount();
});
