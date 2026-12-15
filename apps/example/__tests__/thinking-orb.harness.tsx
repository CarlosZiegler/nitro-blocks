import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { createTestDriver } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";
import { ThinkingOrb, thinkingOrbPrimitive, type ThinkingOrbStatus } from "nitro-blocks/thinking-orb";
import { reportGpu, sampleEffect, waitForFrames } from "./effects-support";

function orb(status: ThinkingOrbStatus, level = 0, reducedMotion = false) {
  return (
    <ThemeProvider scheme="light" reducedMotion={reducedMotion}>
      <ThinkingOrb.Root label="Assistant" busyLabel="Thinking" status={status} level={level} size="lg" />
    </ThemeProvider>
  );
}

it("renders the orb natively and blends its stage and voice level on the display link", async () => {
  if (Platform.OS !== "ios") return;
  const mounted = await render(orb("thinking"));
  const sample = await waitForFrames("orb", 30);
  expect(sample.stage).toBe(1);
  reportGpu("orb", sample);

  await mounted.rerender(orb("speaking", 0.8));
  // The stage eases from 1 to 2 and the level rises with its attack, without JavaScript frames.
  await waitFor(() => {
    const now = sampleEffect("orb");
    expect(now?.stage).toBe(2);
    expect(now?.level).toBeCloseTo(0.8, 2);
  });

  await mounted.rerender(orb("speaking", 0.8, true));
  await waitFor(() => expect(sampleEffect("orb")?.running).toBe(false));
  await mounted.unmount();
});

it("is one busy status for the agent and the controller while thinking", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = thinkingOrbPrimitive.createApi();
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <ThinkingOrb.Root label="Assistant" status="thinking" api={api} />
      </ThemeProvider>
    </AgentProvider>,
  );
  const entry = agent.query({ role: "status", name: "Assistant" })[0];
  expect(entry?.component).toBe("ThinkingOrb");
  expect(entry?.value).toBe("thinking");
  expect(entry?.state).toEqual({ busy: true });
  expect(entry?.actions).toEqual([]);
  expect(api.current?.getState()).toMatchObject({ status: "thinking", busy: true });
  await mounted.unmount();
});
