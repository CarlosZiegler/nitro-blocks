import { useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider } from "nitro-blocks/agent";
import { ControlField, controlFieldPrimitive } from "nitro-blocks/control-field";
import { Switch, switchPrimitive } from "nitro-blocks/switch";
import { mountFormsRegistry } from "./forms-support";

it("forwards a row action to its native switch and disables both activation paths", async () => {
  const toggle = switchPrimitive.createApi();
  const api = controlFieldPrimitive.createApi();
  const { registry, agent } = mountFormsRegistry();
  const example = (disabled: boolean) => (
    <AgentProvider registry={registry} route="forms">
      <ControlField.Root label="Email updates" description="Weekly summary" disabled={disabled} api={api} controlApi={toggle}
        control={(field) => <Switch.Root {...field} api={toggle}><Switch.Control /></Switch.Root>} />
    </AgentProvider>
  );
  const mounted = await render(example(false));
  const row = agent.query({ role: "group" })[0]!;
  expect(row.actions).toEqual([]);
  expect(api.current?.press()).toBe("accepted");
  await waitFor(() => expect(agent.query({ role: "switch" })[0]?.value).toBe(true));
  await mounted.rerender(example(true));
  expect(api.current?.press()).toBe("disabled");
  expect(toggle.current?.toggle()).toBe("disabled");
  expect(agent.query({ role: "switch" })[0]?.state).toMatchObject({ disabled: true });
});

it("lets the trailing control settle an agent toggle and continue a multi-step run", async () => {
  const toggle = switchPrimitive.createApi();
  const { registry, agent } = mountFormsRegistry();
  function Example({ accept }: { accept: boolean }) {
    const [enabled, setEnabled] = useState(false);
    return (
      <AgentProvider registry={registry} route="forms">
        <ControlField.Root label="Email updates" controlApi={toggle}
          control={(field) => <Switch.Root {...field} value={enabled} api={toggle}
            onValueChange={accept ? setEnabled : undefined}><Switch.Control /></Switch.Root>} />
      </AgentProvider>
    );
  }
  const mounted = await render(<Example accept={false} />);
  const row = agent.query({ role: "group" })[0]!;
  const control = agent.query({ role: "switch" })[0]!;
  const steps = [{ ref: control.ref, action: "toggle" }, { ref: control.ref, action: "toggle" }];
  expect(await agent.act({ steps: [{ ref: row.ref, action: "press" }] })).toEqual([{ status: "unavailable" }]);
  expect(await agent.act({ steps })).toEqual([{ status: "refused" }]);
  await mounted.rerender(<Example accept />);
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }, { status: "accepted" }]);
  await waitFor(() => expect(agent.query({ role: "switch" })[0]?.value).toBe(false));
});
