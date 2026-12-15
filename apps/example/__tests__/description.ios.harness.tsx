import { expect, it, render } from "nitro-ui-harness";
import { Description } from "nitro-blocks/description";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";

it("carries the native disabled trait on a standalone description", async () => {
  const probe = new EditorProbe();
  const message = "Shown on invoices.";
  const mounted = await render(<Description.Root disabled>{message}</Description.Root>);
  expect(probe.readSemantics(message, false)).toMatchObject({ disabled: true });
  await mounted.rerender(<Description.Root>{message}</Description.Root>);
  expect(probe.readSemantics(message, false)).toMatchObject({ disabled: false });
});
