import { createRegistry } from "../../../packages/nitro-blocks/src/agent/registry";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Dialog, dialogPrimitive } from "nitro-blocks/dialog";

it("mounts the dialog presenter and expires modal refs on close", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const api = dialogPrimitive.createApi();
  let saves = 0;
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <Dialog.Root
        label="Open editor"
        title="Edit draft"
        cancelLabel="Cancel"
        api={api}
        variant="custom"
        actions={[
          {
            id: "save",
            label: "Save",
            onPress: () => {
              saves += 1;
            },
          },
        ]}
      />
    </AgentProvider>,
  );
  expect(api.current?.open()).toBe("accepted");
  await waitFor(() => expect(registry.query({ role: "dialog" })).toHaveLength(1));
  const [dialog] = registry.query({ role: "dialog" });
  const steps = [{ ref: dialog.ref, action: "press", args: "save" }];
  expect(await registry.act({ steps })).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(registry.query({ role: "dialog" })).toHaveLength(0));
  expect(await registry.act({ steps })).toEqual([{ status: "stale-ref" }]);
  expect(saves).toBe(1);
  await mounted.unmount();
  expect(api.current).toBeUndefined();
});

it("keeps a dialog approval valid across equivalent inline options", async () => {
  let approve = (approved: boolean) => {};
  const registry = createRegistry(() => ({
    approved: new Promise<boolean>((resolve) => {
      approve = resolve;
    }),
    cancel: () => approve(false),
  }));
  registry.setForeground("route");
  const api = dialogPrimitive.createApi();
  const calls: string[] = [];
  function example(revision: string, message = "Delete draft?") {
    const choice = {
      id: "delete",
      label: "Delete",
      destructive: true,
      confirm: { message, approveLabel: "Delete", cancelLabel: "Cancel" },
      onPress: (details: { source: string }) => calls.push(`${revision}:${details.source}`),
    };
    return (
      <AgentProvider route="route" registry={registry}>
        <Dialog.Root
          label="Open"
          title="Draft"
          defaultValue
          cancelLabel="Cancel"
          api={api}
          actions={[choice]}
        />
      </AgentProvider>
    );
  }
  const mounted = await render(example("first"));

  const read = () => registry.query({ role: "dialog" });
  await waitFor(() => expect(read()).toHaveLength(1));
  const pending = registry.act({
    steps: [{ ref: read()[0].ref, action: "press", args: "delete" }],
  });
  await mounted.rerender(example("second", "Delete a different draft?"));
  approve(true);
  expect(await pending).toEqual([{ status: "unavailable" }]);
  expect(calls).toEqual([]);

  const retried = registry.act({
    steps: [{ ref: read()[0].ref, action: "press", args: "delete" }],
  });
  await mounted.rerender(example("third", "Delete a different draft?"));
  approve(true);
  expect(await retried).toEqual([{ status: "accepted" }]);
  expect(calls).toEqual(["third:agent"]);
  await mounted.unmount();
});
