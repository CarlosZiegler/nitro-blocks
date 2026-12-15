import { useState } from "react";
import { expect, it, render } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import { Switch, switchPrimitive, type SwitchValue } from "nitro-blocks/switch";
import { createTestDriver } from "nitro-blocks/testing";

it("reconciles a native Switch when the controlled owner refuses or accepts", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = switchPrimitive.createApi();
  const sources: ActionSource[] = [];

  function Example({
    accept,
    disabled,
    identity,
  }: {
    accept: boolean;
    disabled?: boolean;
    identity: string;
  }) {
    const [value, setValue] = useState<SwitchValue>(false);
    return (
      <AgentProvider registry={registry} route="catalog">
        <Switch.Root
          label="Notifications"
          value={value}
          disabled={disabled}
          api={api}
          agentId={identity}
          onValueChange={(next, details) => {
            sources.push(details.source);
            if (accept) setValue(next);
          }}
        />
      </AgentProvider>
    );
  }

  const mounted = await render(<Example accept={false} identity="one" />);
  const entry = agent.query({ role: "switch", name: "Notifications" })[0];
  if (!entry) throw new Error("Missing mounted Switch");
  const steps = [{ ref: entry.ref, action: "toggle" }];
  expect(entry.value).toBe(false);
  expect(await agent.act({ steps })).toEqual([{ status: "refused" }]);
  expect(agent.snapshot()[0]?.value).toBe(false);
  expect(
    await agent.act({ steps: [{ ref: entry.ref, action: "setChecked", args: "true" }] }),
  ).toEqual([{ status: "invalid-arguments" }]);

  await mounted.rerender(<Example accept identity="one" />);
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }]);
  expect(agent.snapshot()[0]?.value).toBe(true);
  expect(sources).toEqual(["agent", "agent"]);

  await mounted.rerender(<Example accept disabled identity="two" />);
  expect(await agent.act({ steps })).toEqual([{ status: "stale-ref" }]);
  expect(api.current?.toggle()).toBe("disabled");
  expect(agent.snapshot()[0]?.actions).toEqual([]);
  await mounted.unmount();
  expect(api.current).toBeUndefined();
});
