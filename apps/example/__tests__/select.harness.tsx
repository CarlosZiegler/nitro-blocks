import { useState } from "react";

import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Select, selectPrimitive } from "nitro-blocks/select";

it("keeps a native picker open after controlled refusal and expires its ref on close", async () => {
  const api = selectPrimitive.createApi();
  const registry = createAgentRegistry();
  registry.setForeground("route");
  const requested: string[] = [];
  const mounted = await render(
    <AgentProvider route="route" registry={registry}>
      <Select.Root
        label="Priority"
        placeholder="Choose"
        doneLabel="Done"
        cancelLabel="Cancel"
        api={api}
        value="normal"
        items={[
          { key: "normal", label: "Normal" },
          { key: "high", label: "High" },
          { key: "urgent", label: "Urgent", disabled: true },
        ]}
        onValueChange={(value, details) => {
          requested.push(`${value}:${details.source}`);
          if (details.source === "user") details.preventDefault();
        }}
      />
    </AgentProvider>,
  );
  expect(api.current?.open()).toBe("accepted");
  await waitFor(() => expect(registry.query({ role: "listbox" })).toHaveLength(1));
  const [picker] = registry.query({ role: "listbox" });
  expect(picker.options).toEqual([
    { key: "normal", name: "Normal" },
    { key: "high", name: "High" },
  ]);
  expect(await api.current?.select("missing")).toBe("unavailable");
  expect(
    await registry.act({ steps: [{ ref: picker.ref, action: "select", args: "urgent" }] }),
  ).toEqual([{ status: "disabled" }]);
  expect(
    await registry.act({ steps: [{ ref: picker.ref, action: "select", args: "high" }] }),
  ).toEqual([{ status: "refused" }]);
  expect(await api.current?.select("high", "user")).toBe("refused");
  expect(requested).toEqual(["high:agent", "high:user"]);
  expect(registry.query({ role: "listbox" })[0]?.value).toBe("normal");
  expect(api.current?.close()).toBe("accepted");
  await waitFor(() => expect(registry.query({ role: "combobox" })).toHaveLength(1));
  expect(await registry.act({ steps: [{ ref: picker.ref, action: "close" }] })).toEqual([
    { status: "stale-ref" },
  ]);
  await mounted.unmount();
});

it("reports a controlled selection only after the owner has committed it", async () => {
  const api = selectPrimitive.createApi();
  const registry = createAgentRegistry();
  registry.setForeground("route");

  function Example() {
    const [value, setValue] = useState<string | null>("normal");
    return (
      <AgentProvider route="route" registry={registry}>
        <Select.Root
          label="Priority"
          placeholder="Choose"
          doneLabel="Done"
          cancelLabel="Cancel"
          api={api}
          value={value}
          items={[
            { key: "normal", label: "Normal" },
            { key: "high", label: "High" },
          ]}
          onValueChange={setValue}
        />
      </AgentProvider>
    );
  }

  const mounted = await render(<Example />);
  expect(api.current?.open()).toBe("accepted");
  await waitFor(() => expect(registry.query({ role: "listbox" })).toHaveLength(1));
  const [picker] = registry.query({ role: "listbox" });
  expect(
    await registry.act({ steps: [{ ref: picker.ref, action: "select", args: "high" }] }),
  ).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(registry.query({ role: "combobox" })[0]?.value).toBe("high"));
  await mounted.unmount();
});
