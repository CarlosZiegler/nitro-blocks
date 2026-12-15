import { useState } from "react";
import { expect, it, render } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import { ChoiceCard, choiceCardPrimitive } from "nitro-blocks/choice-card";
import { createTestDriver } from "nitro-blocks/testing";

const items = [
  { value: "monthly", title: "Monthly", price: "$12" },
  { value: "yearly", title: "Yearly", price: "$96" },
  { value: "enterprise", title: "Enterprise", disabled: true },
];

it("mounts ChoiceCard and applies only the choice the owner accepts", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = choiceCardPrimitive.createApi();
  const sources: ActionSource[] = [];

  function Example({ accept, agentId }: { accept: boolean; agentId?: string }) {
    const [value, setValue] = useState<readonly string[]>(["monthly"]);
    return (
      <AgentProvider registry={registry} route="catalog">
        <ChoiceCard.Root
          label="Plan"
          selection="single"
          value={value}
          api={api}
          agentId={agentId}
          items={items}
          onValueChange={(next, details) => {
            sources.push(details.source);
            if (accept) setValue(next);
          }}
        />
      </AgentProvider>
    );
  }

  const mounted = await render(<Example accept={false} />);
  const entry = agent.query({ name: "Plan" })[0];
  if (!entry) throw new Error("Missing mounted ChoiceCard");
  const steps = [{ ref: entry.ref, action: "select", args: "yearly" }];
  expect(entry.value).toBe("monthly");
  expect(entry.options).toEqual([
    { key: "monthly", name: "Monthly" },
    { key: "yearly", name: "Yearly" },
  ]);
  expect(await agent.act({ steps: [{ ...steps[0], args: "enterprise" }] })).toEqual([{ status: "disabled" }]);
  expect(await agent.act({ steps })).toEqual([{ status: "refused" }]);
  expect(agent.snapshot()[0]?.value).toBe("monthly");

  await mounted.rerender(<Example accept />);
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }]);
  expect(agent.snapshot()[0]?.value).toBe("yearly");
  expect(sources).toEqual(["agent", "agent"]);
  await mounted.rerender(<Example accept agentId="replacement" />);
  expect(await agent.act({ steps })).toEqual([{ status: "stale-ref" }]);
  const replacement = agent.snapshot()[0];
  if (!replacement) throw new Error("Missing rebound control");
  const rebound = [{ ref: replacement.ref, action: "select", args: "monthly" }];
  expect(await agent.act({ steps: rebound })).toEqual([{ status: "accepted" }]);
  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(await agent.act({ steps: rebound })).toEqual([{ status: "stale-ref" }]);
});
