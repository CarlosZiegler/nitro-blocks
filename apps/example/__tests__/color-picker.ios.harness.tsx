import { useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { registerView } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { ColorPicker, colorPickerPrimitive } from "nitro-blocks/color-picker";
import type { ActionSource } from "nitro-blocks/core";
import { createTestDriver } from "nitro-blocks/testing";
import { NativeColorWell } from "../../../packages/nitro-blocks/src/native/selection/NativeColorWell.nitro";
import { NativeSemanticsView } from "../../../packages/nitro-blocks/src/native/semantics/NativeSemanticsView.nitro";

const swatches = [
  { value: "#0054C6", label: "Ocean" },
  { value: "#15803D", label: "Forest" },
  { value: "#0000FF80", label: "Cobalt", disabled: true },
  { value: "#9333EA80", label: "Orchid" },
];

it("mounts ColorPicker, inspects native host props, and reconciles agent and native callbacks", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = colorPickerPrimitive.createApi();
  const sources: ActionSource[] = [];
  const wells: NativeColorWell[] = [];
  const writes: string[] = [];
  const radios = new Map<string, NativeSemanticsView>();

  registerView("KitColorWell", () => {
    const native = new NativeColorWell();
    const original = native.setValue.bind(native);
    Object.defineProperty(native, "setValue", {
      value(hex: string) {
        writes.push(hex);
        original(hex);
      },
    });
    wells.push(native);
    return native;
  });
  registerView("KitSemantics", ({ role, label }) => {
    const native = new NativeSemanticsView();
    if (role === "radio" && label) radios.set(label, native);
    return native;
  });

  function Example({
    accept,
    disabled,
    supportsAlpha = false,
    agentId,
  }: {
    accept: boolean;
    disabled?: boolean;
    supportsAlpha?: boolean;
    agentId?: string;
  }) {
    const [value, setValue] = useState("#0054C6");
    return (
      <AgentProvider registry={registry} route="catalog">
        <ColorPicker.Root
          label="Accent color"
          title="Choose accent"
          hint="Used for primary actions"
          value={value}
          disabled={disabled}
          supportsAlpha={supportsAlpha}
          swatches={swatches}
          api={api}
          agentId={agentId}
          onValueChange={(next, details) => {
            sources.push(details.source);
            if (accept) setValue(next);
          }}
        />
      </AgentProvider>
    );
  }

  const mounted = await render(<Example accept={false} />);
  try {
    const well = wells[0];
    if (!well) throw new Error("Missing mounted NativeColorWell");
    expect(well.label).toBe("Accent color");
    expect(well.title).toBe("Choose accent");
    expect(well.hint).toBe("Used for primary actions");
    expect(well.disabled).toBe(false);
    expect(well.supportsAlpha).toBe(false);
    expect(well.onChange).toBeDefined();
    expect(writes.at(-1)).toBe("#0054C6");

    const entry = agent.query({ role: "radiogroup", name: "Accent color" })[0];
    if (!entry) throw new Error("Missing mounted ColorPicker");
    expect(entry.value).toBe("#0054C6");
    expect(entry.options).toEqual([
      { key: "#0054C6", name: "Ocean" },
      { key: "#15803D", name: "Forest" },
      { key: "#9333EA", name: "Orchid" },
    ]);

    // Controlled refusal via native callback reconciles the native well back to the committed hex.
    const writesBeforeRefusal = writes.length;
    well.onChange?.("#15803D");
    await waitFor(() => expect(writes.length).toBeGreaterThan(writesBeforeRefusal));
    expect(writes.at(-1)).toBe("#0054C6");
    expect(agent.snapshot()[0]?.value).toBe("#0054C6");

    const setForest = [{ ref: entry.ref, action: "setColor", args: "#15803d" }];
    expect(await agent.act({ steps: setForest })).toEqual([{ status: "refused" }]);
    expect(agent.snapshot()[0]?.value).toBe("#0054C6");

    expect(
      await agent.act({ steps: [{ ref: entry.ref, action: "setColor", args: "invalid" }] }),
    ).toEqual([{ status: "invalid-arguments" }]);

    // Alpha-policy disabled swatch check when supportsAlpha is false.
    expect(
      await agent.act({ steps: [{ ref: entry.ref, action: "setColor", args: "#0000FF80" }] }),
    ).toEqual([{ status: "disabled" }]);

    await mounted.rerender(<Example accept />);
    // Controlled acceptance via native callback updates state and writes the accepted hex.
    well.onChange?.("#9333EA");
    await waitFor(() => expect(agent.snapshot()[0]?.value).toBe("#9333EA"));
    expect(writes.at(-1)).toBe("#9333EA");
    // Enabled swatch with alpha in its definition is selected when supportsAlpha is false.
    expect(radios.get("Orchid")?.selected).toBe(true);

    expect(await agent.act({ steps: setForest })).toEqual([{ status: "accepted" }]);
    expect(agent.snapshot()[0]?.value).toBe("#15803D");
    expect(writes.at(-1)).toBe("#15803D");

    await mounted.rerender(<Example accept supportsAlpha />);
    expect(well.supportsAlpha).toBe(true);
    well.onChange?.("#0054C680");
    await waitFor(() => expect(agent.snapshot()[0]?.value).toBe("#0054C680"));
    expect(writes.at(-1)).toBe("#0054C680");

    await mounted.rerender(<Example accept disabled />);
    expect(well.disabled).toBe(true);
    expect(await agent.act({ steps: setForest })).toEqual([{ status: "disabled" }]);
    expect(api.current?.setColor("#0054C6")).toBe("disabled");

    await mounted.rerender(<Example accept agentId="rebound" />);
    expect(await agent.act({ steps: setForest })).toEqual([{ status: "stale-ref" }]);

    expect(sources).toEqual(["user", "agent", "user", "agent", "user"]);
  } finally {
    await mounted.unmount();
    registerView("KitColorWell", () => new NativeColorWell());
    registerView("KitSemantics", () => new NativeSemanticsView());
  }
  expect(api.current).toBeUndefined();
});
