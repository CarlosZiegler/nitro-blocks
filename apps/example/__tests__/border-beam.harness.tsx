import { ExampleSupport } from "app-examplesupport";
import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Text, View } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { BorderBeam, borderBeamPrimitive } from "nitro-blocks/border-beam";
import { ScrollShadow } from "nitro-blocks/scroll-shadow";
import { createTestDriver } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";
import { reportGpu, sampleEffect, waitForFrames, waitForIdle } from "./effects-support";

it("draws the beam on the GPU, fades it out through the controller and stops the clock", async () => {
  if (Platform.OS !== "ios") return;
  const api = borderBeamPrimitive.createApi();
  const mounted = await render(
    <ThemeProvider scheme="light">
      <BorderBeam.Root api={api} layout={{ width: 280, height: 120 }}>
        <Text>Summarizing</Text>
      </BorderBeam.Root>
    </ThemeProvider>,
  );
  const sample = await waitForFrames("borderBeam", 30);
  expect(sample.running).toBe(true);
  expect(sample.animated).toBe(true);
  reportGpu("borderBeam", sample);

  expect(api.current?.setActive(false)).toBe("accepted");
  await mounted.rerender(
    <ThemeProvider scheme="light">
      <BorderBeam.Root api={api} layout={{ width: 280, height: 120 }}>
        <Text>Summarizing</Text>
      </BorderBeam.Root>
    </ThemeProvider>,
  );
  const idle = await waitForIdle("borderBeam");
  expect(idle.stage).toBe(0);
  expect(idle.animated).toBe(false);
  await mounted.unmount();
});

it("holds the beam still under reduced motion and stays out of the agent registry without an id", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="dark" reducedMotion>
        <BorderBeam.Root layout={{ width: 200, height: 80 }} />
      </ThemeProvider>
    </AgentProvider>,
  );
  expect(agent.snapshot()).toHaveLength(0);
  if (Platform.OS === "ios") {
    const idle = await waitForIdle("borderBeam");
    expect(idle.frames).toBeGreaterThan(0);
    expect(idle.animated).toBe(false);
  }
  await mounted.unmount();
});

it("stops drawing when the scroll viewport clips the beam and resumes when it returns", async () => {
  if (Platform.OS !== "ios") return;
  const support = new ExampleSupport();
  const mounted = await render(
    <ThemeProvider scheme="light">
      <ScrollShadow layout={{ width: 280, height: 160 }}>
        <BorderBeam.Root layout={{ width: 240, height: 80 }} />
        <View layout={{ height: 260 }} />
      </ScrollShadow>
    </ThemeProvider>,
  );
  try {
    await waitForFrames("borderBeam");
    support.scrollToFraction(1, false);
    // Let submitted GPU work finish, then sample across several refresh intervals.
    await new Promise<void>((resolve) => setTimeout(resolve, 300));
    const clipped = sampleEffect("borderBeam");
    expect(clipped?.frames ?? 0).toBeGreaterThan(0);
    await new Promise<void>((resolve) => setTimeout(resolve, 300));
    expect(sampleEffect("borderBeam")?.frames).toBe(clipped?.frames);

    support.scrollToFraction(0, false);
    await waitFor(() => {
      expect(sampleEffect("borderBeam")?.frames ?? 0).toBeGreaterThan(clipped?.frames ?? 0);
    });
  } finally {
    await mounted.unmount();
  }
});

it("suspends the effect clock on UIKit background notification and resumes in the foreground", async () => {
  if (Platform.OS !== "ios") return;
  const support = new ExampleSupport();
  const mounted = await render(
    <ThemeProvider scheme="light">
      <BorderBeam.Root layout={{ width: 240, height: 80 }} />
    </ThemeProvider>,
  );
  try {
    await waitForFrames("borderBeam");
    support.postEffectApplicationVisibility(true);
    await waitForIdle("borderBeam");
    // Let submitted GPU work finish before checking that the frame count stays fixed.
    await new Promise<void>((resolve) => setTimeout(resolve, 150));
    const backgrounded = sampleEffect("borderBeam");
    expect(backgrounded?.frames ?? 0).toBeGreaterThan(0);
    await new Promise<void>((resolve) => setTimeout(resolve, 300));
    expect(sampleEffect("borderBeam")?.frames).toBe(backgrounded?.frames);

    support.postEffectApplicationVisibility(false);
    await waitFor(() => {
      expect(sampleEffect("borderBeam")?.frames ?? 0).toBeGreaterThan(backgrounded?.frames ?? 0);
    });
  } finally {
    support.postEffectApplicationVisibility(false);
    await mounted.unmount();
  }
});
