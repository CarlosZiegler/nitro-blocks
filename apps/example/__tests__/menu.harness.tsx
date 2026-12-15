import { createRegistry } from "../../../packages/nitro-blocks/src/agent/registry";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Menu, menuPrimitive } from "nitro-blocks/menu";

it("opens a native action list and invalidates item refs after dispatch", async () => {
  const api = menuPrimitive.createApi();
  const registry = createAgentRegistry();
  registry.setForeground("route");
  const calls: string[] = [];
  const view = await render(
    <AgentProvider route="route" registry={registry}>
      <Menu.Root
        label="More actions"
        name="Draft actions"
        cancelLabel="Cancel"
        api={api}
        groups={[
          {
            items: [
              {
                id: "copy",
                label: "Copy",
                onPress: (details) => {
                  calls.push(details.source);
                },
              },
              {
                id: "delete",
                label: "Delete",
                destructive: true,
                onPress: () => {
                  calls.push("delete");
                },
                confirm: {
                  message: "Delete draft?",
                  approveLabel: "Delete",
                  cancelLabel: "Cancel",
                },
              },
            ],
          },
        ]}
      />
    </AgentProvider>,
  );
  expect(api.current?.open()).toBe("accepted");
  await waitFor(() => expect(registry.query({ role: "menu" })).toHaveLength(1));
  const [menu] = registry.query({ role: "menu" });
  expect(menu.actions).toContainEqual({ name: "press", confirm: true });
  const steps = [{ ref: menu.ref, action: "press", args: "copy" }];
  expect(await registry.act({ steps })).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(registry.query({ role: "menu" })).toHaveLength(0));
  expect(await registry.act({ steps })).toEqual([{ status: "stale-ref" }]);
  expect(calls).toEqual(["agent"]);
  await view.unmount();
});

it("keeps a menu approval valid across equivalent inline options", async () => {
  let approve = (approved: boolean) => {};
  const registry = createRegistry(() => ({
    approved: new Promise<boolean>((resolve) => {
      approve = resolve;
    }),
    cancel: () => approve(false),
  }));
  registry.setForeground("route");
  const api = menuPrimitive.createApi();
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
        <Menu.Root
          label="Open"
          name="Draft actions"
          cancelLabel="Cancel"
          api={api}
          groups={[{ items: [choice] }]}
        />
      </AgentProvider>
    );
  }
  const mounted = await render(example("first"));
  // UIKit may still be completing the preceding menu's presentation and dismissal.
  await waitFor(() => expect(api.current?.open()).toBe("accepted"), { timeout: 3000 });
  const read = () => registry.query({ role: "menu" });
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

it("dispatches a leaf through a nested section and keeps disabled descendants unavailable", async () => {
  const api = menuPrimitive.createApi();
  const registry = createAgentRegistry();
  registry.setForeground("route");
  const calls: string[] = [];
  const mounted = await render(
    <AgentProvider route="route" registry={registry}>
      <Menu.Root label="Sort" name="Draft commands" cancelLabel="Cancel" api={api} groups={[
        { label: "Sort drafts", items: [{
          id: "sort", label: "Sort by", icon: "arrow.up.arrow.down", items: [
            { id: "name", label: "Name", icon: "textformat", selected: true, onPress: ({ source }) => { calls.push(source); } },
            { id: "locked", label: "Locked options", disabled: true, items: [
              { id: "date", label: "Date", onPress: () => { calls.push("date"); } },
            ] },
          ],
        }] },
      ]} />
    </AgentProvider>,
  );
  // UIKit may still be completing the preceding menu's presentation and dismissal.
  await waitFor(() => expect(api.current?.open()).toBe("accepted"), { timeout: 3000 });
  await waitFor(() => expect(registry.query({ role: "menu" })).toHaveLength(1));
  const [menu] = registry.query({ role: "menu" });
  expect(menu.options).toEqual([{ key: "name", name: "Name" }]);
  expect(api.current?.press("date")).toBe("disabled");
  expect(await registry.act({ steps: [{ ref: menu.ref, action: "press", args: "name" }] })).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(registry.query({ role: "menu" })).toHaveLength(0));
  expect(calls).toEqual(["agent"]);
  await mounted.unmount();
});
