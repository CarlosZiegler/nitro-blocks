import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Description } from "nitro-blocks/description";
import { Input, inputPrimitive } from "nitro-blocks/input";
import { Label } from "nitro-blocks/label";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";

it("keeps a native editor's spoken hint in sync with its helper text", async () => {
  const api = inputPrimitive.createApi();
  const probe = new EditorProbe();
  const example = (description?: string) => (
    <Label.Scope label="Workspace" description={description}>
      {(field) => <><Label.Root /><Input.Root {...field} api={api} /><Description.Root /></>}
    </Label.Scope>
  );
  const mounted = await render(example("Used in your workspace URL."));
  expect(api.current?.focus()).toBe("accepted");
  expect(probe.read().hint).toBe("Used in your workspace URL.");
  await mounted.rerender(example("Shown on invoices."));
  await waitFor(() => expect(probe.read().hint).toBe("Shown on invoices."));
  await mounted.rerender(example());
  await waitFor(() => expect(probe.read().hint).toBe(""));
});
