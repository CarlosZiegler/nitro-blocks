import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { AgentProvider } from "nitro-blocks/agent";
import { Input, inputPrimitive } from "nitro-blocks/input";
import { Label } from "nitro-blocks/label";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";
import { mountFormsRegistry } from "./forms-support";

// Android scales editor text through the system font scale, so only iOS can set a per-editor size category.
const setsTextSize = Platform.OS === "ios";

it("links a visible required label to a native editor through the scope", async () => {
  const { registry, agent } = mountFormsRegistry();
  const api = inputPrimitive.createApi();
  const probe = new EditorProbe();
  const example = (label: string) => (
    <AgentProvider registry={registry} route="forms">
      <Label.Scope label={label}>
        {(field) => <><Label.Root required /><Input.Root {...field} api={api} /></>}
      </Label.Scope>
    </AgentProvider>
  );
  const mounted = await render(example("First name"));
  expect(api.current?.focus()).toBe("accepted");
  expect(probe.setTextSize("First name", "UICTContentSizeCategoryXL")).toBe(setsTextSize);
  expect(agent.query({ role: "textbox" })[0]?.name).toBe("First name");
  await mounted.rerender(example("Given name"));
  await waitFor(() => expect(agent.query({ role: "textbox" })[0]?.name).toBe("Given name"));
  expect(probe.setTextSize("Given name", "UICTContentSizeCategoryL")).toBe(setsTextSize);
});
