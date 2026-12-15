import { useState } from "react";
import { expect, it, render } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import { SegmentedControl, segmentedControlPrimitive } from "nitro-blocks/segmented-control";
import { createTestDriver } from "nitro-blocks/testing";

it("mounts SegmentedControl and applies only eligible choices accepted by the owner", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = segmentedControlPrimitive.createApi();
  const sources: ActionSource[] = [];

  function Example({ accept, agentId }: { accept: boolean; agentId?: string }) {
    const [value, setValue] = useState("first");
    return (
      <AgentProvider registry={registry} route="catalog">
        <SegmentedControl.Root
          label="Layout"
          value={value}
          api={api}
          agentId={agentId}
          onValueChange={(next, details) => {
            sources.push(details.source);
            if (accept) setValue(next);
          }}
        >
          <SegmentedControl.Segment value="first" label="First" />
          <SegmentedControl.Segment value="second" label="Second" />
          <SegmentedControl.Segment value="disabled" label="Disabled" disabled />
        </SegmentedControl.Root>
      </AgentProvider>
    );
  }

  const mounted = await render(<Example accept={false} />);
  const entry = agent.query({ name: "Layout" })[0];
  if (!entry) throw new Error("Missing mounted SegmentedControl");
  const steps = [{ ref: entry.ref, action: "select", args: "second" }];
  expect(entry.value).toBe("first");
  expect(entry.options).toEqual([
    { key: "first", name: "First" },
    { key: "second", name: "Second" },
  ]);
  expect(await agent.act({ steps: [{ ...steps[0], args: "disabled" }] })).toEqual([
    { status: "disabled" },
  ]);
  expect(await agent.act({ steps })).toEqual([{ status: "refused" }]);
  expect(agent.snapshot()[0]?.value).toBe("first");

  await mounted.rerender(<Example accept />);
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }]);
  expect(agent.snapshot()[0]?.value).toBe("second");
  expect(sources).toEqual(["agent", "agent"]);
  await mounted.rerender(<Example accept agentId="replacement" />);
  expect(await agent.act({ steps })).toEqual([{ status: "stale-ref" }]);
  const replacement = agent.snapshot()[0];
  if (!replacement) throw new Error("Missing rebound control");
  const rebound = [{ ref: replacement.ref, action: "select", args: "first" }];
  expect(await agent.act({ steps: rebound })).toEqual([{ status: "accepted" }]);
  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(await agent.act({ steps: rebound })).toEqual([{ status: "stale-ref" }]);
});

it("requests a fallback option in a fragment and waits for the controlled owner", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const changes: string[] = [];

  function Example({ accept }: { accept: boolean }) {
    const [value, setValue] = useState("removed");
    return (
      <AgentProvider registry={registry} route="catalog">
        <SegmentedControl.Root
          label="Preference"
          value={value}
          onValueChange={(next) => {
            changes.push(next);
            if (accept) setValue(next);
          }}
        >
          <>
            <SegmentedControl.Segment value="first" label="First" />
            <SegmentedControl.Segment value="second" label="Second" />
          </>
        </SegmentedControl.Root>
      </AgentProvider>
    );
  }

  const mounted = await render(<Example accept={false} />);
  const entry = agent.snapshot()[0];
  if (!entry) throw new Error("Missing fallback control");
  const steps = [{ ref: entry.ref, action: "select", args: "first" }];
  expect(entry.value).toBe("first");
  expect(await agent.act({ steps })).toEqual([{ status: "refused" }]);
  await mounted.rerender(<Example accept />);
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }]);
  expect(changes).toEqual(["first", "first"]);
});
