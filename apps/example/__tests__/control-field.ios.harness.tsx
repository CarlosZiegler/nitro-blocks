import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider } from "nitroui-kit/agent";
import { ControlField } from "nitroui-kit/control-field";
import type { ActionSource } from "nitroui-kit/core";
import { EditorProbe } from "../../../packages/nitroui-kit/src/native/editing/EditorProbe.nitro";
import { mountFormsRegistry } from "./forms-support";

it("exposes the explicit row action and uses the visible compound text in its accessibility button", async () => {
  const probe = new EditorProbe();
  const { registry, agent } = mountFormsRegistry();
  const pressed: ActionSource[] = [];
  const example = (description?: string, disabled = false) => (
    <AgentProvider registry={registry} route="forms">
      <ControlField.Root label="Root name" description="Root hint" disabled={disabled}
        onPress={(details) => pressed.push(details.source)}>
        <ControlField.Leading>
          <ControlField.Label>Visible name</ControlField.Label>
          <ControlField.Description>{description}</ControlField.Description>
        </ControlField.Leading>
      </ControlField.Root>
    </AgentProvider>
  );
  const mounted = await render(example("Visible hint"));
  await waitFor(() => expect(probe.readSemantics("Visible name", false)).toMatchObject({
    button: true, disabled: false, hint: "Visible hint",
  }));
  expect(probe.readSemantics("Visible name", true)?.activated).toBe(true);
  const row = agent.query({ name: "Visible name" })[0]!;
  expect(row.text).toBe("Visible hint");
  expect(await agent.act({ steps: [{ ref: row.ref, action: "press" }] })).toEqual([{ status: "accepted" }]);
  expect(pressed).toEqual(["user", "agent"]);
  await mounted.rerender(example(undefined, true));
  await waitFor(() => expect(probe.readSemantics("Visible name", false)).toMatchObject({
    button: true, disabled: true, hint: "Root hint",
  }));
  expect(probe.readSemantics("Visible name", true)?.activated).toBe(false);
  expect(pressed).toHaveLength(2);
});
