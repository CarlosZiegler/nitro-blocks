import { expect, it, render, waitFor } from "nitro-ui-harness";
import { View, type ViewRef } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Surface } from "nitro-blocks/surface";
import { createTestDriver } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";

it("pads its content with the token, registers nothing for the agent, and renders in both schemes", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const frames: Record<string, ViewRef | null> = {};
  const capture = (key: string) => (view: ViewRef | null) => {
    frames[key] = view;
  };
  const example = (scheme: "light" | "dark") => (
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme={scheme}>
        <View layout={{ alignItems: "flex-start", gap: 8 }}>
          <View ref={capture("lg")}>
            <Surface padding="lg" shadow>
              <View layout={{ width: 40, height: 20 }} />
            </Surface>
          </View>
          <View ref={capture("none")}>
            <Surface variant="tertiary" padding="none" radius="sm">
              <View layout={{ width: 40, height: 20 }} />
            </Surface>
          </View>
        </View>
      </ThemeProvider>
    </AgentProvider>
  );
  const mounted = await render(example("light"));
  await waitFor(() => {
    // Frames snap to physical pixels, so at fractional densities (2.625x) sizes land within half a point.
    expect(frames.lg?.getFrame().height).toBeCloseTo(20 + 16 * 2, 0);
    expect(frames.lg?.getFrame().width).toBeCloseTo(40 + 16 * 2, 0);
    expect(frames.none?.getFrame().height).toBeCloseTo(20, 0);
  });
  expect(agent.snapshot()).toEqual([]);
  await mounted.rerender(example("dark"));
  await waitFor(() => expect(frames.lg?.getFrame().height).toBeCloseTo(52, 0));
  await mounted.unmount();
});
