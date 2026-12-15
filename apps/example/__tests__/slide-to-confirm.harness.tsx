import { ExampleSupport } from "app-examplesupport";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { registerView } from "nitro-ui-renderer";
import { AgentProvider } from "nitro-blocks/agent";
import { SlideToConfirm, slideToConfirmPrimitive } from "nitro-blocks/slide-to-confirm";
import { createTestDriver, createTestRegistry } from "nitro-blocks/testing";
import { NativeSlideConfirm } from "../../../packages/nitro-blocks/src/native/fintech/NativeSlideConfirm.nitro";

it("uses the same confirmation state for accessible native activation and an approved agent action", async () => {
  let native: NativeSlideConfirm | undefined;
  const api = slideToConfirmPrimitive.createApi();
  const registry = createTestRegistry(() => ({ approved: Promise.resolve(true), cancel() {} }));
  registry.setForeground("wallet");
  const agent = createTestDriver(registry);
  const reasons: string[] = [];
  let finish: ((accepted: boolean) => void) | undefined;
  registerView("KitSlideConfirm", () => {
    native = new NativeSlideConfirm();
    return native;
  });
  const screen = await render(
    <AgentProvider registry={registry} route="wallet">
      <SlideToConfirm.Root
        api={api}
        agentId="transfer"
        label="Send transfer"
        hint="Double-tap to send"
        pendingLabel="Sending"
        successLabel="Sent"
        errorLabel="Try again"
        confirm={{ message: "Send this transfer?", approveLabel: "Send", cancelLabel: "Cancel" }}
        onConfirm={({ reason }) => {
          reasons.push(reason);
          return new Promise<boolean>((resolve) => {
            finish = resolve;
          });
        }}
      />
    </AgentProvider>,
  );
  try {
    expect(native?.appearance?.hint).toBe("Double-tap to send");
    expect(new ExampleSupport().activateAccessibilityElement("Send transfer")).toBe(true);
    await waitFor(() => expect(native?.appearance?.phase).toBe("pending"));
    expect(new ExampleSupport().activateAccessibilityElement("Send transfer")).toBe(false);
    expect(api.current?.confirm()).toBe("disabled");
    finish?.(true);
    await waitFor(() => expect(native?.appearance?.phase).toBe("success"));
    expect(api.current?.reset()).toBe("accepted");
    const entry = await waitFor(() => {
      const current = agent.query({ name: "Send transfer" })[0];
      expect(current?.actions).toEqual([{ name: "confirm", confirm: true }]);
      return current;
    });
    expect(await agent.act({ steps: [{ ref: entry!.ref, action: "confirm" }] })).toEqual([
      { status: "accepted" },
    ]);
    expect(reasons).toEqual(["activate", "confirm"]);
    finish?.(false);
    await waitFor(() => expect(native?.appearance?.phase).toBe("error"));
  } finally {
    await screen.unmount();
    registerView("KitSlideConfirm", () => new NativeSlideConfirm());
  }
});
