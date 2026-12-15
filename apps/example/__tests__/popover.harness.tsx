import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Popover, popoverPrimitive } from "nitro-blocks/popover";
import type { NativeDialog } from "../../../packages/nitro-blocks/src/components/dialog/NativeDialog.nitro";
import { DialogHost } from "../../../packages/nitro-blocks/src/components/dialog/native-dialog";

it("settles controlled popover visibility and expires its presentation after close", async () => {
  const api = popoverPrimitive.createApi();
  const registry = createAgentRegistry();
  registry.setForeground("route");
  const changes: string[] = [];
  function example(open: boolean, blocked = false) {
    return (
      <AgentProvider route="route" registry={registry}>
        <Popover.Root
          label="Sharing details"
          title="Who can view?"
          message="Team members can view this draft."
          arrow="up"
          api={api}
          open={open}
          onOpenChange={(next, details) => {
            changes.push(`${next}:${details.source}`);
            if (blocked) details.preventDefault();
          }}
        />
      </AgentProvider>
    );
  }
  const mounted = await render(example(false));
  const [trigger] = registry.query({ name: "Sharing details" });
  expect(await registry.act({ steps: [{ ref: trigger.ref, action: "open" }] })).toEqual([{ status: "refused" }]);
  await mounted.rerender(example(true, true));
  await waitFor(() => expect(registry.query({ role: "dialog" })).toHaveLength(1));
  const [popover] = registry.query({ role: "dialog" });
  const steps = [{ ref: popover.ref, action: "close" }];
  expect(await registry.act({ steps })).toEqual([{ status: "refused" }]);
  await mounted.rerender(example(false));
  await waitFor(() => expect(registry.query({ role: "dialog" })).toHaveLength(0));
  expect(await registry.act({ steps })).toEqual([{ status: "stale-ref" }]);
  expect(changes).toEqual(["true:agent", "false:agent"]);
  const saved = api.current;
  await mounted.unmount();
  expect(saved?.open()).toBe("unavailable");
});

it("bridges arrow direction, glass and motion to the shared native presentation host", async () => {
  let host: NativeDialog | null = null;
  const mounted = await render(
    <DialogHost
      ref={(view) => { host = view; }}
      presentationMode="popover"
      custom
      open={false}
      arrow="left"
      title="Details"
      cancelLabel=""
      choices={[]}
      dark
      glass
      animatePresentation={false}
      onCancel={() => {}}
      onChoice={() => {}}
    />,
  );
  await waitFor(() => {
    expect(host?.presentationMode).toBe("popover");
    expect(host?.arrow).toBe("left");
    expect(host?.glass).toBe(true);
    expect(host?.animatePresentation).toBe(false);
  });
  await mounted.unmount();
});
