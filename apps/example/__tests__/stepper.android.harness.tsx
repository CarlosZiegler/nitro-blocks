import { useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { registerView } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import { Stepper, stepperPrimitive } from "nitro-blocks/stepper";
import { createTestDriver } from "nitro-blocks/testing";
import { NativeSemanticsView } from "../../../packages/nitro-blocks/src/native/semantics/NativeSemanticsView.nitro";

// Android has no system stepper, so the kit draws two semantic buttons around the value.
it("renders Stepper as decrement and increment buttons and reconciles touch, agent and limits", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = stepperPrimitive.createApi();
  const changes: [number, ActionSource][] = [];
  const buttons = new Map<string, NativeSemanticsView>();

  registerView("KitSemantics", ({ role, label }) => {
    const native = new NativeSemanticsView();
    if (role === "button" && label) buttons.set(label, native);
    return native;
  });

  function Example({ accept, disabled, wraps = false }: { accept: boolean; disabled?: boolean; wraps?: boolean }) {
    const [value, setValue] = useState(2);
    return (
      <AgentProvider registry={registry} route="catalog">
        <Stepper.Root
          label="Guests"
          hint="Up to 4 people"
          min={1}
          max={4}
          step={1}
          wraps={wraps}
          value={value}
          disabled={disabled}
          api={api}
          formatValue={(n) => `${n} guests`}
          onValueChange={(next, details) => {
            changes.push([next, details.source]);
            if (accept) setValue(next);
          }}
        />
      </AgentProvider>
    );
  }

  const mounted = await render(<Example accept={false} />);
  try {
    const decrement = () => buttons.get("Decrease Guests");
    const increment = () => buttons.get("Increase Guests");
    expect(decrement()?.value).toBe("2 guests");
    expect(increment()?.hint).toBe("Up to 4 people");
    expect(decrement()?.disabled).toBe(false);

    const entry = agent.query({ role: "spinbutton", name: "Guests" })[0];
    if (!entry) throw new Error("Missing mounted Stepper");
    expect(entry.value).toBe(2);
    expect(entry.range).toEqual({ min: 1, max: 4, step: 1 });

    // A refused touch leaves the owner's value in place.
    increment()?.onActivateWithOrigin?.(true);
    await waitFor(() => expect(changes).toEqual([[3, "user"]]));
    expect(agent.snapshot()[0]?.value).toBe(2);

    await mounted.rerender(<Example accept />);
    increment()?.onActivateWithOrigin?.(true);
    await waitFor(() => expect(agent.snapshot()[0]?.value).toBe(3));
    expect(increment()?.value).toBe("3 guests");

    const inc = [{ ref: entry.ref, action: "increment" }];
    expect(await agent.act({ steps: inc })).toEqual([{ status: "accepted" }]);
    // At the maximum the increment button disables itself.
    await waitFor(() => expect(increment()?.disabled).toBe(true));

    await mounted.rerender(<Example accept wraps />);
    await waitFor(() => expect(increment()?.disabled).toBe(false));
    expect(await agent.act({ steps: inc })).toEqual([{ status: "accepted" }]);
    expect(agent.snapshot()[0]?.value).toBe(1);

    await mounted.rerender(<Example accept disabled />);
    await waitFor(() => expect(decrement()?.disabled).toBe(true));
    expect(await agent.act({ steps: inc })).toEqual([{ status: "disabled" }]);
    expect(api.current?.setValue(2)).toBe("disabled");
  } finally {
    await mounted.unmount();
    registerView("KitSemantics", () => new NativeSemanticsView());
  }
  expect(api.current).toBeUndefined();
});
