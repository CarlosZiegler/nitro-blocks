import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { createTestDriver } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";
import { VoiceRing, type VoiceRingStatus } from "nitro-blocks/voice-ring";
import { reportGpu, sampleEffect, waitForFrames } from "./effects-support";

function ring(status: VoiceRingStatus, level = 0) {
  return (
    <ThemeProvider scheme="dark">
      <VoiceRing.Root label="Voice" busyLabel="Thinking" status={status} level={level} size="lg" />
    </ThemeProvider>
  );
}

it("bends with the level while listening and spins while processing", async () => {
  if (Platform.OS !== "ios") return;
  const mounted = await render(ring("listening", 0.7));
  await waitFor(() => expect(sampleEffect("voiceRing")?.level).toBeCloseTo(0.7, 2));
  reportGpu("voiceRing", await waitForFrames("voiceRing", 30));
  await mounted.rerender(ring("processing"));
  await waitFor(() => expect(sampleEffect("voiceRing")?.stage).toBe(2));
  await mounted.unmount();
});

it("reports processing as busy to the agent", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">{ring("processing")}</AgentProvider>,
  );
  const entry = agent.query({ role: "status", name: "Voice" })[0];
  expect(entry?.component).toBe("VoiceRing");
  expect(entry?.state).toEqual({ busy: true });
  await mounted.unmount();
});
