import { ExampleSupport } from "app-examplesupport";
import { useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { processColor, registerView } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import { Stepper, stepperPrimitive } from "nitro-blocks/stepper";
import { createTestDriver } from "nitro-blocks/testing";
import { defaultTokens, ThemeProvider } from "nitro-blocks/theme";
import { NativeStepper } from "../../../packages/nitro-blocks/src/native/selection/NativeStepper.nitro";

it("mounts a native Stepper, inspects host props, and reconciles controlled, native, and disabled updates", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = stepperPrimitive.createApi();
  const changes: [number, ActionSource][] = [];
  const steppers: NativeStepper[] = [];
  const writes: [number, string][] = [];

  registerView("KitStepper", () => {
    const native = new NativeStepper();
    const original = native.setValue.bind(native);
    Object.defineProperty(native, "setValue", {
      value(value: number, description: string) {
        writes.push([value, description]);
        original(value, description);
      },
    });
    steppers.push(native);
    return native;
  });

  function Example({
    accept,
    disabled,
    wraps = false,
    agentId,
  }: {
    accept: boolean;
    disabled?: boolean;
    wraps?: boolean;
    agentId?: string;
  }) {
    const [value, setValue] = useState(2);
    return (
      <AgentProvider registry={registry} route="catalog">
        <ThemeProvider scheme="light">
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
            agentId={agentId}
            formatValue={(n) => `${n} guests`}
            onValueChange={(next, details) => {
              changes.push([next, details.source]);
              if (accept) setValue(next);
            }}
          />
        </ThemeProvider>
      </AgentProvider>
    );
  }

  const mounted = await render(<Example accept={false} />);
  try {
    const host = steppers[0];
    if (!host) throw new Error("Missing mounted NativeStepper");
    expect(host.label).toBe("Guests");
    expect(host.hint).toBe("Up to 4 people");
    expect(host.minimumValue).toBe(1);
    expect(host.maximumValue).toBe(4);
    expect(host.stepValue).toBe(1);
    expect(host.wraps).toBe(false);
    expect(host.disabled).toBe(false);
    expect(host.tintColor).toBe(processColor(defaultTokens.light.colors.accent));
    expect(host.onChange).toBeDefined();
    expect(host.onAdjust).toBeDefined();
    expect(writes.at(-1)).toEqual([2, "2 guests"]);

    const entry = agent.query({ role: "spinbutton", name: "Guests" })[0];
    if (!entry) throw new Error("Missing mounted Stepper");
    expect(entry.value).toBe(2);
    expect(entry.text).toBe("2 guests");
    expect(entry.range).toEqual({ min: 1, max: 4, step: 1 });

    // Controlled refusal through native touch callback reconciles back to 2.
    const writesBeforeRefusal = writes.length;
    host.onChange?.(true);
    await waitFor(() => expect(writes.length).toBeGreaterThan(writesBeforeRefusal));
    expect(writes.at(-1)).toEqual([2, "2 guests"]);
    expect(agent.snapshot()[0]?.value).toBe(2);

    const inc = [{ ref: entry.ref, action: "increment" }];
    expect(await agent.act({ steps: inc })).toEqual([{ status: "refused" }]);
    expect(agent.snapshot()[0]?.value).toBe(2);

    await mounted.rerender(<Example accept />);
    // Controlled acceptance through native touch callback.
    host.onChange?.(true);
    await waitFor(() => expect(agent.snapshot()[0]?.value).toBe(3));
    expect(writes.at(-1)).toEqual([3, "3 guests"]);

    // Accessibility adjustment preserves user source without error.
    host.onAdjust?.(false);
    await waitFor(() => expect(agent.snapshot()[0]?.value).toBe(2));
    expect(changes.at(-1)).toEqual([2, "user"]);

    expect(await agent.act({ steps: inc })).toEqual([{ status: "accepted" }]);
    expect(agent.snapshot()[0]?.value).toBe(3);

    expect(await agent.act({ steps: [{ ref: entry.ref, action: "setValue", args: 4 }] })).toEqual([
      { status: "accepted" },
    ]);
    expect(agent.snapshot()[0]?.value).toBe(4);

    await mounted.rerender(<Example accept wraps />);
    expect(host.wraps).toBe(true);
    expect(await agent.act({ steps: inc })).toEqual([{ status: "accepted" }]);
    expect(agent.snapshot()[0]?.value).toBe(1);

    expect(await agent.act({ steps: [{ ref: entry.ref, action: "decrement" }] })).toEqual([
      { status: "accepted" },
    ]);
    expect(agent.snapshot()[0]?.value).toBe(4);

    await mounted.rerender(<Example accept disabled />);
    expect(host.disabled).toBe(true);
    expect(await agent.act({ steps: inc })).toEqual([{ status: "disabled" }]);
    expect(api.current?.setValue(2)).toBe("disabled");

    await mounted.rerender(<Example accept agentId="rebound" />);
    expect(await agent.act({ steps: inc })).toEqual([{ status: "stale-ref" }]);
    expect(changes.length).toBeGreaterThanOrEqual(7);
  } finally {
    await mounted.unmount();
    registerView("KitStepper", () => new NativeStepper());
  }
  expect(api.current).toBeUndefined();
});

it("exercises UIKit stepper events, accessibility adjustments, limits, and wrapping", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const steppers: NativeStepper[] = [];
  const writes: [number, string][] = [];

  registerView("KitStepper", () => {
    const native = new NativeStepper();
    const original = native.setValue.bind(native);
    Object.defineProperty(native, "setValue", {
      value(value: number, description: string) {
        writes.push([value, description]);
        original(value, description);
      },
    });
    steppers.push(native);
    return native;
  });

  function UnevenAndRange({ max, wraps = false }: { max: number; wraps?: boolean }) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <Stepper.Root label="Uneven" min={0} max={10} step={3} wraps={wraps} defaultValue={9} />
        <Stepper.Root label="Range" min={0} max={max} step={1} defaultValue={8} />
      </AgentProvider>
    );
  }

  const mounted = await render(<UnevenAndRange max={10} />);
  try {
    const unevenHost = steppers[0];
    if (!unevenHost) throw new Error("Missing uneven NativeStepper");
    expect(unevenHost.minimumValue).toBe(0);
    expect(unevenHost.maximumValue).toBe(10);
    expect(unevenHost.stepValue).toBe(3);
    expect(unevenHost.wraps).toBe(false);

    const support = new ExampleSupport();
    const readUneven = () => agent.query({ role: "spinbutton", name: "Uneven" })[0]?.value;
    async function adjust(increment: boolean, accessibility: boolean, expected: number) {
      expect(support.adjustStepper("Uneven", increment, accessibility)).toBe(true);
      await waitFor(() => expect(readUneven()).toBe(expected));
    }

    // Send UIKit valueChanged actions through the pivot and verify its next enabled range.
    await adjust(true, false, 10);
    expect(support.adjustStepper("Uneven", true, false)).toBe(false);
    await adjust(false, false, 9);
    await adjust(false, true, 6);
    await adjust(false, true, 3);
    await adjust(false, true, 0);
    expect(support.adjustStepper("Uneven", false, false)).toBe(false);
    await adjust(false, true, 0);

    // Drive the host's actual accessibility Increment/Decrement overrides in both directions.
    await mounted.rerender(<UnevenAndRange max={10} wraps />);
    expect(unevenHost.wraps).toBe(true);
    await adjust(false, true, 10);
    await adjust(true, true, 0);
    await adjust(false, false, 10);
    await adjust(true, false, 0);

    // Uncontrolled range lowering and restoring updates readout and snapshot immediately.
    expect(agent.query({ role: "spinbutton", name: "Range" })[0]?.value).toBe(8);
    expect(agent.query({ role: "spinbutton", name: "Range" })[0]?.text).toBe("8");
    await mounted.rerender(<UnevenAndRange max={5} />);
    expect(agent.query({ role: "spinbutton", name: "Range" })[0]?.value).toBe(5);
    expect(agent.query({ role: "spinbutton", name: "Range" })[0]?.text).toBe("5");
    await mounted.rerender(<UnevenAndRange max={10} />);
    expect(agent.query({ role: "spinbutton", name: "Range" })[0]?.value).toBe(8);
    expect(agent.query({ role: "spinbutton", name: "Range" })[0]?.text).toBe("8");
    expect(writes.at(-1)).toEqual([8, "8"]);
  } finally {
    await mounted.unmount();
    registerView("KitStepper", () => new NativeStepper());
  }
});
