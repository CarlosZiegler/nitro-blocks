import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { View } from "nitro-ui-renderer";
import { GenerationLoader, type GenerationLoaderStatus } from "nitro-blocks/generation-loader";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { createTestDriver } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";
import { reportGpu, sampleEffect, waitForFrames } from "./effects-support";

function loader(status: GenerationLoaderStatus) {
  return (
    <ThemeProvider scheme="light">
      <GenerationLoader.Root label="Lake" busyLabel="Generating" status={status} revealDuration={0.4} layout={{ width: 240, height: 240 }}>
        <View layout={{ flex: 1 }} style={{ background: "#87C3EF" }} />
      </GenerationLoader.Root>
    </ThemeProvider>
  );
}

it("churns while generating, dissolves on complete and then stops drawing", async () => {
  if (Platform.OS !== "ios") return;
  const mounted = await render(loader("generating"));
  const sample = await waitForFrames("generation", 30);
  expect(sample.animated).toBe(true);
  reportGpu("generation", sample);

  await mounted.rerender(loader("complete"));
  await waitFor(() => {
    const now = sampleEffect("generation");
    expect(now?.stage).toBe(1);
    expect(now?.running).toBe(false);
  });
  await mounted.unmount();
});

it("is a busy image until complete", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const mounted = await render(<AgentProvider registry={registry} route="catalog">{loader("generating")}</AgentProvider>);
  expect(agent.query({ role: "image", name: "Lake" })[0]?.state).toEqual({ busy: true });
  await mounted.rerender(<AgentProvider registry={registry} route="catalog">{loader("complete")}</AgentProvider>);
  expect(agent.query({ role: "image", name: "Lake" })[0]?.state).toEqual({ busy: false });
  await mounted.unmount();
});
