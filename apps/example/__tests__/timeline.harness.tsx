import { useState } from "react";
import { expect, it, render } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitroui-kit/agent";
import type { ActionSource } from "nitroui-kit/core";
import { Timeline, timelinePrimitive, type TimelineItem } from "nitroui-kit/timeline";
import { createTestDriver } from "nitroui-kit/testing";

const items: TimelineItem[] = [
  { id: "placed", title: "Placed", time: "9:02 am", status: "done" },
  { id: "delivery", title: "Out for delivery", time: "2:14 pm", status: "current" },
  { id: "arriving", title: "Arriving", status: "upcoming" },
];

it("completes a Timeline step only when the log can accept it", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = timelinePrimitive.createApi();
  const calls: string[] = [];
  const sources: ActionSource[] = [];

  function Example({ listen }: { listen: boolean }) {
    const [steps, setSteps] = useState(items);
    return (
      <AgentProvider registry={registry} route="catalog">
        <Timeline.Root
          label="Delivery"
          items={steps}
          api={api}
          onComplete={
            listen
              ? (id, details) => {
                calls.push(id);
                sources.push(details.source);
                setSteps((current) => current.map((step) => (step.id === id ? { ...step, status: "done" } : step)));
              }
              : undefined
          }
        />
      </AgentProvider>
    );
  }

  const mounted = await render(<Example listen={false} />);
  const entry = agent.query({ name: "Delivery" })[0];
  if (!entry) throw new Error("Missing mounted Timeline");
  expect(entry.value).toBe("delivery");
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "complete", args: "missing" }] })).toEqual([
    { status: "unavailable" },
  ]);
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "complete", args: "delivery" }] })).toEqual([
    { status: "unavailable" },
  ]);

  await mounted.rerender(<Example listen />);
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "complete", args: "placed" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(calls).toEqual([]);
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "complete", args: "delivery" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(calls).toEqual(["delivery"]);
  expect(sources).toEqual(["agent"]);

  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "complete", args: "arriving" }] })).toEqual([
    { status: "stale-ref" },
  ]);
});
