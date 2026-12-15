import { expect, it, render, waitFor } from "nitro-ui-harness";
import { ActionSheet, actionSheetPrimitive, type ActionSheetAction } from "nitro-blocks/action-sheet";
import { AgentProvider } from "nitro-blocks/agent";
import { createTestRegistry } from "nitro-blocks/testing";
import type { NativeDialog } from "../../../packages/nitro-blocks/src/components/dialog/NativeDialog.nitro";
import { DialogHost } from "../../../packages/nitro-blocks/src/components/dialog/native-dialog";

it("scopes native action-sheet choices and dispatches a destructive action once after approval", async () => {
  const calls: string[] = [];
  const prompts: string[] = [];
  const registry = createTestRegistry(({ message }) => {
    prompts.push(message);
    return { approved: Promise.resolve(true), cancel() {} };
  });
  registry.setForeground("route");
  const api = actionSheetPrimitive.createApi();
  const actions: readonly ActionSheetAction[] = [
    { id: "archive", label: "Archive", disabled: true, onPress: () => { calls.push("archive"); } },
    {
      id: "delete", label: "Delete", role: "destructive",
      confirm: { message: "Delete this draft?", approveLabel: "Delete", cancelLabel: "Cancel" },
      onPress: ({ source }) => { calls.push(source); },
    },
    { id: "cancel", label: "Cancel", role: "cancel", onPress: () => { calls.push("cancel"); } },
  ];
  function example(disabled: boolean) {
    return (
      <AgentProvider registry={registry} route="route">
        <ActionSheet.Root api={api} label="Open actions" title="Draft actions" actions={actions} disabled={disabled} />
      </AgentProvider>
    );
  }
  const mounted = await render(example(true));
  expect(api.current?.open()).toBe("disabled");
  await mounted.rerender(example(false));
  expect(api.current?.open()).toBe("accepted");
  await waitFor(() => expect(registry.query({ role: "dialog" })).toHaveLength(1));
  const [sheet] = registry.query({ role: "dialog" });
  expect(api.current?.press("archive")).toBe("disabled");
  const steps = [{ ref: sheet.ref, action: "press", args: "delete" }];
  expect(await registry.act({ steps })).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(registry.query({ name: "Open actions" })).toHaveLength(1));
  expect(await registry.act({ steps })).toEqual([{ status: "stale-ref" }]);
  expect(calls).toEqual(["agent"]);
  expect(prompts).toEqual(["Delete this draft?"]);
  await mounted.unmount();
});

it("bridges action-sheet roles and disabled choices to the native presentation host", async () => {
  let host: NativeDialog | null = null;
  const cancel = { id: "cancel", label: "Cancel", disabled: false, destructive: false, cancel: true };
  const mounted = await render(
    <DialogHost
      ref={(view) => { host = view; }}
      presentationMode="action-sheet"
      custom={false}
      open={false}
      title="Draft"
      message="Choose an action"
      cancelLabel=""
      choices={[cancel]}
      dark={false}
      animatePresentation={false}
      onCancel={() => {}}
      onChoice={() => {}}
    />,
  );
  await waitFor(() => {
    expect(host?.presentationMode).toBe("action-sheet");
    expect(host?.choices).toEqual([cancel]);
  });
  await mounted.unmount();
});
