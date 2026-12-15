import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { AgentProvider } from "nitro-blocks/agent";
import { Input, inputPrimitive } from "nitro-blocks/input";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";
import { mountFormsRegistry } from "./forms-support";

// The small input still meets the platform's minimum touch target: 44pt on iOS, 48dp on Android.
const minimumHeight = Platform.OS === "android" ? 48 : 44;

it("keeps a controlled native input on its owner's value and expires its actions", async () => {
  const api = inputPrimitive.createApi();
  const probe = new EditorProbe();
  const { registry, agent } = mountFormsRegistry();
  const requests: string[] = [];
  const example = (value: string, disabled: boolean) => (
    <AgentProvider registry={registry} route="forms">
      <Input.Root label="Quantity" hint="Use the total." keyboard="number" value={value}
        disabled={disabled} size="sm" api={api} onValueChange={(requested) => { requests.push(requested); }}>
        <Input.Editor />
      </Input.Root>
    </AgentProvider>
  );
  const mounted = await render(example("4", false));
  const field = agent.query({ name: "Quantity" })[0]!;
  const actions = api.current!;
  expect(actions.focus()).toBe("accepted");
  expect(probe.read()).toMatchObject({ text: "4", hint: "Use the total.", numberPad: true, height: minimumHeight });
  expect((await agent.act({ steps: [{ ref: field.ref, action: "setValue", args: "8" }] }))[0]).toEqual({ status: "refused" });
  expect(requests).toEqual(["8"]);
  expect(probe.read().text).toBe("4");
  await mounted.rerender(example("8", true));
  await waitFor(() => expect(probe.read().text).toBe("8"));
  expect(actions.clear()).toBe("disabled");
  await mounted.unmount();
  expect(actions.clear()).toBe("unavailable");
  expect((await agent.act({ steps: [{ ref: field.ref, action: "clear" }] }))[0]).toEqual({ status: "stale-ref" });
});
