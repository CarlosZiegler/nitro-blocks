import { useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider } from "nitro-blocks/agent";
import { InputOTP, inputOTPPrimitive } from "nitro-blocks/input-otp";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";
import { mountFormsRegistry } from "./forms-support";

it("moves the native caret and active slot to the end of a new code written while focused", async () => {
  const api = inputOTPPrimitive.createApi();
  const probe = new EditorProbe();
  const active = new Map<number, boolean>();
  const styles = {
    slot: ({ state }: { state: { active: boolean } }) => {
      active.set(2, state.active);
      return {};
    },
  };
  await render(
    <InputOTP.Root label="Verification code, 6 digits" api={api} styles={styles}>
      <InputOTP.Slots><InputOTP.Slot index={2} /></InputOTP.Slots>
    </InputOTP.Root>,
  );
  expect(api.current?.focus()).toBe("accepted");
  expect(probe.read().caret).toBe(0);
  expect(api.current?.setValue("24")).toBe("accepted");
  await waitFor(() => {
    expect(probe.read()).toMatchObject({ text: "24", caret: 2 });
    expect(active.get(2)).toBe(true);
  });
  expect(probe.type("7")).toBe(true);
  await waitFor(() => expect(probe.read()).toMatchObject({ text: "247", caret: 3 }));
});

it("pastes a whole code into the number-pad autofill editor and keeps it out of the agent snapshot", async () => {
  const api = inputOTPPrimitive.createApi();
  const { registry, agent } = mountFormsRegistry();
  const probe = new EditorProbe();
  const completed: string[] = [];
  function Example({ accept }: { accept: boolean }) {
    const [value, setValue] = useState("");
    return (
      <AgentProvider registry={registry} route="forms">
        <InputOTP.Root label="Verification code, 6 digits" value={value} api={api}
          onValueChange={accept ? setValue : undefined} onComplete={(code) => { completed.push(code); }} />
      </AgentProvider>
    );
  }
  const mounted = await render(<Example accept={false} />);
  expect(api.current?.focus()).toBe("accepted");
  const reading = probe.read();
  expect(reading).toMatchObject({ oneTimeCodeAutofill: true, numberPad: true });
  // The editor frame snaps to physical pixels, which is not a whole point at fractional densities.
  expect(reading.height).toBeCloseTo(44, 0);
  const field = agent.query({ role: "textbox" })[0]!;
  expect(field.value).toBeUndefined();
  expect((await agent.act({ steps: [{ ref: field.ref, action: "setValue", args: "123456" }] }))[0]).toEqual({ status: "refused" });
  expect(completed).toEqual([]);
  await mounted.rerender(<Example accept />);
  expect(probe.type("12 34-56")).toBe(true);
  await waitFor(() => expect(completed).toEqual(["123456"]));
  expect(probe.read().text).toBe("123456");
  expect(agent.query({ role: "textbox" })[0]?.value).toBeUndefined();
  expect((await agent.act({ steps: [{ ref: field.ref, action: "clear" }] }))[0]).toEqual({ status: "accepted" });
  await waitFor(() => expect(probe.read().text).toBe(""));
  expect(completed).toHaveLength(1);
});
