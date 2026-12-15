import { ExampleSupport } from "app-examplesupport";
import { Platform } from "nitro-ui-core";
import { useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Text, View } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Button } from "nitro-blocks/button";
import { AutoSkeleton, Skeleton, skeletonPrimitive } from "nitro-blocks/skeleton";
import { createTestDriver } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";

it("keeps the native pulse animation through layout and theme changes", async () => {
  if (Platform.OS !== "ios") return;
  const support = new ExampleSupport();
  const label = "Loading devices";
  function example(width: number, scheme: "light" | "dark", reducedMotion = false) {
    return (
      <ThemeProvider scheme={scheme} reducedMotion={reducedMotion}>
        <Skeleton.Root label={label} layout={{ width }} />
      </ThemeProvider>
    );
  }

  const mounted = await render(example(200, "light"));
  await waitFor(() => expect(support.sampleShimmerMarker(label, true)).toBe(true));
  expect(support.sampleShimmerMarker(label, false)).toBe(true);

  await mounted.rerender(example(260, "light"));
  expect(support.sampleShimmerMarker(label, false)).toBe(true);

  await mounted.rerender(example(260, "dark"));
  expect(support.sampleShimmerMarker(label, false)).toBe(true);

  await mounted.rerender(example(260, "dark", true));
  expect(support.sampleShimmerMarker(label, false)).toBeUndefined();
  await mounted.rerender(example(260, "dark"));
  await waitFor(() => expect(support.sampleShimmerMarker(label, false)).toBe(false));
  await mounted.unmount();
});

it("exposes one named busy region, stays static under reduced motion, and swaps to loaded content", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = skeletonPrimitive.createApi();

  function example(loading: boolean, reducedMotion: boolean) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <ThemeProvider scheme="light" reducedMotion={reducedMotion}>
          <Skeleton.Root
            label="Loading devices"
            busyLabel="In progress"
            variant="row"
            count={2}
            loading={loading}
            api={api}
          >
            <Text>Loaded devices</Text>
          </Skeleton.Root>
        </ThemeProvider>
      </AgentProvider>
    );
  }

  const mounted = await render(example(true, false));
  const entry = agent.query({ role: "status", name: "Loading devices" })[0];
  if (!entry) throw new Error("Missing mounted Skeleton");

  expect(agent.snapshot()).toHaveLength(1);
  expect(entry.component).toBe("Skeleton");
  expect(entry.state).toEqual({ busy: true });
  expect(entry.value).toBe("In progress");
  expect(entry.actions).toEqual([]);
  expect(api.current?.getState()).toEqual({
    loading: true,
    animated: true,
    reducedMotion: false,
    animation: "pulse",
  });

  await mounted.rerender(example(true, true));
  expect(api.current?.getState()).toEqual({
    loading: true,
    animated: false,
    reducedMotion: true,
    animation: "pulse",
  });

  await mounted.rerender(example(false, true));
  expect(agent.snapshot()).toEqual([]);
  expect(api.current?.getState()).toEqual({
    loading: false,
    animated: false,
    reducedMotion: true,
    animation: "pulse",
  });

  await mounted.unmount();
  expect(api.current).toBeUndefined();
});

it("does not throw when custom Skeleton.Shape and Skeleton.Line children finish loading", async () => {
  const api = skeletonPrimitive.createApi();

  function customExample(loading: boolean) {
    return (
      <Skeleton.Root label="Loading profile" loading={loading} api={api}>
        <Skeleton.Shape width={40} height={40} radius={20} />
        <Skeleton.Line width="60%" height={12} />
        {!loading ? <Text>Loaded profile</Text> : null}
      </Skeleton.Root>
    );
  }

  const mounted = await render(customExample(true));
  expect(api.current?.getState().loading).toBe(true);

  await mounted.rerender(customExample(false));
  expect(api.current?.getState().loading).toBe(false);

  await mounted.unmount();
  expect(api.current).toBeUndefined();
});

it("shares one busy region across a skeleton group", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = skeletonPrimitive.createApi();

  function example(loading: boolean) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <Skeleton.Group label="Loading feed" busyLabel="In progress" loading={loading} api={api}>
          <Skeleton.Root label="Title" variant="text" count={2} />
          <Skeleton.Root label="Body" variant="text" count={3} />
        </Skeleton.Group>
      </AgentProvider>
    );
  }

  const mounted = await render(example(true));
  expect(agent.snapshot()).toHaveLength(1);
  const entry = agent.query({ role: "status", name: "Loading feed" })[0];
  if (!entry) throw new Error("Missing skeleton group");
  expect(entry.state).toEqual({ busy: true });
  expect(api.current?.getState()).toMatchObject({ loading: true, animated: true });

  await mounted.rerender(example(false));
  expect(agent.snapshot()).toEqual([]);
  expect(api.current?.getState().loading).toBe(false);

  await mounted.unmount();
  expect(api.current).toBeUndefined();
});

function Keeper() {
  const [ticks, setTicks] = useState(0);
  return <Button.Root label={`Kept ${ticks}`} onPress={() => setTicks((value) => value + 1)} />;
}

it("keeps a child's state when group loading ends and lets a nested group inherit it", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);

  function example(loading: boolean) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <ThemeProvider scheme="light">
          <Skeleton.Group label="Outer" loading={loading}>
            <Keeper />
            <Skeleton.Group label="Inner" loading>
              <Skeleton.Root label="Row" variant="text" count={1} />
            </Skeleton.Group>
          </Skeleton.Group>
        </ThemeProvider>
      </AgentProvider>
    );
  }

  const mounted = await render(example(true));
  expect(agent.query({ role: "status", name: "Outer" })).toHaveLength(1);
  expect(agent.query({ role: "status", name: "Inner" })).toEqual([]);
  const kept = agent.query({ role: "button", name: "Kept 0" })[0];
  if (!kept) throw new Error("Missing stateful child");
  expect(await agent.act({ steps: [{ ref: kept.ref, action: "press" }] })).toEqual([
    { status: "accepted" },
  ]);

  await mounted.rerender(example(false));
  expect(agent.query({ role: "status", name: "Outer" })).toEqual([]);
  expect(agent.query({ role: "status", name: "Inner" })).toEqual([]);
  const keptAfter = agent.query({ role: "button", name: "Kept 1" })[0];
  if (!keptAfter) throw new Error("Group loading remounted the child");
  expect(await agent.act({ steps: [{ ref: keptAfter.ref, action: "press" }] })).toEqual([
    { status: "accepted" },
  ]);
  await mounted.rerender(example(false));
  expect(agent.query({ role: "button", name: "Kept 2" })).toHaveLength(1);

  await mounted.unmount();
});

it("clips native bones at rounded corners and at the platform ancestor clip", async () => {
  const support = new ExampleSupport();
  const label = "Clipped native trace";
  const mounted = await render(
    <ThemeProvider scheme="light" reducedMotion>
      <AutoSkeleton label={label}>
        <View layout={{ width: 140, height: 112 }} />
      </AutoSkeleton>
    </ThemeProvider>,
  );
  expect(support.configureAutoSkeletonFixture(label, Platform.OS === "ios" ? "mask" : "rounded")).toBe(true);
  await waitFor(() => {
    const [hasBones, inside, corner, overflow, hole] = support.sampleAutoSkeleton(label);
    expect([hasBones, inside, corner, overflow]).toEqual([true, true, false, false]);
    if (Platform.OS === "ios") expect(hole).toBe(false);
  });
  await mounted.unmount();

  if (Platform.OS === "android") {
    for (const fixture of ["unclipped", "plain"]) {
      const plain = await render(
        <ThemeProvider scheme="light" reducedMotion>
          <AutoSkeleton label={label}>
            <View layout={{ width: 140, height: 112 }} />
          </AutoSkeleton>
        </ThemeProvider>,
      );
      expect(support.configureAutoSkeletonFixture(label, fixture)).toBe(true);
      await waitFor(() => {
        const [hasBones, inside, corner, overflow] = support.sampleAutoSkeleton(label);
        expect([hasBones, inside, corner, overflow]).toEqual([true, true, true, fixture === "unclipped"]);
      });
      await plain.unmount();
    }
  }
});

for (const mode of ["pulse", "shimmer", "static"] as const) {
  it(`discovers late native text in a fixed-size ${mode} skeleton`, async () => {
    const support = new ExampleSupport();
    const label = "Late native trace";
    const mounted = await render(
      <ThemeProvider scheme="light" reducedMotion={mode === "static"}>
        <AutoSkeleton label={label} animation={mode === "shimmer" ? "shimmer" : "pulse"}>
          <View layout={{ width: 140, height: 112 }} />
        </AutoSkeleton>
      </ThemeProvider>,
    );
    expect(support.configureAutoSkeletonFixture(label, "empty")).toBe(true);
    await waitFor(() => {
      const [hasBones, , , , , pulse, shimmer] = support.sampleAutoSkeleton(label);
      expect(hasBones).toBe(false);
      if (Platform.OS === "ios") expect([pulse, shimmer]).toEqual([false, false]);
    });
    expect(support.configureAutoSkeletonFixture(label, "late")).toBe(true);
    await waitFor(() => {
      const [hasBones, , , , , pulse, shimmer] = support.sampleAutoSkeleton(label);
      expect(hasBones).toBe(true);
      if (Platform.OS === "ios") expect([pulse, shimmer]).toEqual([mode === "pulse", mode === "shimmer"]);
    });
    await mounted.unmount();
  });
}

it("discovers a newly mounted native child in a fixed-size skeleton", async () => {
  const support = new ExampleSupport();
  const label = "Late native child";
  const mounted = await render(
    <ThemeProvider scheme="light">
      <AutoSkeleton label={label}>
        <View layout={{ width: 140, height: 112 }} />
      </AutoSkeleton>
    </ThemeProvider>,
  );
  await waitFor(() => expect(support.sampleAutoSkeleton(label)[0]).toBe(false));
  expect(support.configureAutoSkeletonFixture(label, "rounded")).toBe(true);
  await waitFor(() => {
    const [hasBones, inside, corner, overflow, , pulse] = support.sampleAutoSkeleton(label);
    expect([hasBones, inside, corner, overflow]).toEqual([true, true, false, false]);
    if (Platform.OS === "ios") expect(pulse).toBe(true);
  });
  await mounted.unmount();
});
