import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider } from "nitro-blocks/agent";
import { Label } from "nitro-blocks/label";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";
import { mountFormsRegistry } from "./forms-support";

it("publishes the compound name to VoiceOver and the agent and omits the empty label", async () => {
  const probe = new EditorProbe();
  const { registry, agent } = mountFormsRegistry();
  const example = (name?: string) => (
    <AgentProvider registry={registry} route="forms">
      <Label.Root required>
        <Label.Text>{name}</Label.Text>
        <Label.Indicator />
      </Label.Root>
      <Label.Root />
    </AgentProvider>
  );
  const mounted = await render(example("Email"));
  await waitFor(() => expect(agent.query({ role: "text" }).map((entry) => entry.name)).toEqual(["Email"]));
  expect(probe.readSemantics("Email", false)).toMatchObject({ button: false, disabled: false });
  expect(probe.readSemantics("*", false)).toBeUndefined();
  await mounted.rerender(example());
  await waitFor(() => expect(agent.snapshot()).toEqual([]));
  expect(probe.readSemantics("Email", false)).toBeUndefined();
});
