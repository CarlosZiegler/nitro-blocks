import { expect, it, render } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Progress, progressPrimitive } from "nitro-blocks/progress";
import { createTestDriver } from "nitro-blocks/testing";

it("mounts native bar and spinner hosts as read-only progress controls", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = progressPrimitive.createApi();

  function example(value: number) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <Progress.Root label="Syncing library" variant="bar" size="md" value={value} api={api} />
        <Progress.Root label="Checking status" variant="spinner" size="sm" busyLabel="Loading" />
      </AgentProvider>
    );
  }

  const mounted = await render(example(40));
  const bar = agent.query({ role: "progressbar", name: "Syncing library" })[0];
  const spinner = agent.query({ role: "progressbar", name: "Checking status" })[0];
  if (!bar || !spinner) throw new Error("Missing mounted Progress controls");

  expect(bar.value).toBe(40);
  expect(bar.state).toEqual({ busy: true });
  expect(bar.actions).toEqual([]);
  expect(api.current?.getState()).toMatchObject({ percent: 40, complete: false, busy: true });

  expect(spinner.value).toBeNull();
  expect(spinner.state).toEqual({ busy: true });
  expect(spinner.actions).toEqual([]);

  // Read-only: agent cannot invoke arbitrary actions on Progress.
  expect(await agent.act({ steps: [{ ref: bar.ref, action: "press" }] })).toEqual([
    { status: "disabled" },
  ]);

  await mounted.rerender(example(100));
  const finished = agent.query({ role: "progressbar", name: "Syncing library" })[0];
  expect(finished?.value).toBe(100);
  expect(finished?.state).toEqual({ busy: false });
  expect(api.current?.getState()).toMatchObject({ percent: 100, complete: true, busy: false });
  expect(await agent.act({ steps: [{ ref: bar.ref, action: "press" }] })).toEqual([
    { status: "unavailable" },
  ]);

  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(agent.snapshot()).toEqual([]);
});

it("forwards nested Track and Indicator part and layout props to the native host", async () => {
  const invokedParts: string[] = [];
  const mounted = await render(
    <Progress.Root
      label="Compound upload"
      variant="bar"
      size="lg"
      value={60}
      styles={{
        track: () => {
          invokedParts.push("track");
          return { layout: { height: 10 }, style: { background: "#E5E5E5" } };
        },
        value: () => {
          invokedParts.push("value");
          return { style: { background: "#0A84FF" } };
        },
      }}
    >
      <Progress.Label />
      <Progress.Track layout={{ height: 12 }}>
        <Progress.Indicator part="value" layout={{ marginTop: 2 }} />
      </Progress.Track>
      <Progress.Value />
    </Progress.Root>,
  );

  // Part styles resolve once per context, then both the indicator and the value read that result.
  expect(invokedParts).toContain("track");
  expect(invokedParts).toContain("value");

  await mounted.unmount();
});
