import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider } from "nitro-blocks/agent";
import { FieldError } from "nitro-blocks/field-error";
import { mountFormsRegistry } from "./forms-support";

it("exposes the alert while a message is present and removes its agent reference when cleared", async () => {
  const { registry, agent } = mountFormsRegistry();
  const example = (message?: string) => (
    <AgentProvider registry={registry} route="forms">
      <FieldError.Root announce={false}>{message}</FieldError.Root>
    </AgentProvider>
  );
  const mounted = await render(example());
  expect(agent.query({ role: "alert" })).toEqual([]);
  await mounted.rerender(example("Use a valid email address."));
  await waitFor(() => expect(agent.query({ role: "alert" })).toHaveLength(1));
  const alert = agent.query({ role: "alert" })[0]!;
  expect(alert.name).toBe("Use a valid email address.");
  expect(alert.actions).toEqual([]);
  await mounted.rerender(example());
  await waitFor(() => expect(agent.query({ role: "alert" })).toEqual([]));
  expect((await agent.act({ steps: [{ ref: alert.ref, action: "press" }] }))[0]).toEqual({ status: "stale-ref" });
});
