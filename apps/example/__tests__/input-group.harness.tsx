import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider } from "nitro-blocks/agent";
import { InputGroup, inputGroupPrimitive } from "nitro-blocks/input-group";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";
import { mountFormsRegistry } from "./forms-support";

it("edits a single native input inside the shared adornment frame", async () => {
  const api = inputGroupPrimitive.createApi();
  const { registry, agent } = mountFormsRegistry();
  const probe = new EditorProbe();
  const commits: string[] = [];
  await render(
    <AgentProvider registry={registry} route="forms">
      <InputGroup.Root label="Price in dollars" defaultValue="24" size="lg" api={api}
        onValueCommit={(value) => { commits.push(value); }}>
        <InputGroup.Prefix>$</InputGroup.Prefix>
        <InputGroup.Input />
        <InputGroup.Suffix>USD</InputGroup.Suffix>
      </InputGroup.Root>
    </AgentProvider>,
  );
  expect(api.current?.focus()).toBe("accepted");
  const reading = probe.read();
  expect(reading).toMatchObject({ text: "24" });
  // The editor frame snaps to physical pixels, which is not a whole point at fractional densities.
  expect(reading.height).toBeCloseTo(52, 0);
  expect(probe.type("3")).toBe(true);
  await waitFor(() => expect(commits).toHaveLength(1));
  await waitFor(() => expect(agent.query({ role: "textbox" })[0]?.value).toBe(probe.read().text));
  const field = agent.query({ role: "textbox" })[0]!;
  expect((await agent.act({ steps: [{ ref: field.ref, action: "clear" }] }))[0]).toEqual({ status: "accepted" });
  await waitFor(() => expect(probe.read().text).toBe(""));
  expect(commits).toHaveLength(2);
});
