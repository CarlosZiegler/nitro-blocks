import { useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { registerView } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { ColorPicker, colorPickerPrimitive } from "nitro-blocks/color-picker";
import type { ActionSource } from "nitro-blocks/core";
import { createTestDriver } from "nitro-blocks/testing";
import { NativeSemanticsView } from "../../../packages/nitro-blocks/src/native/semantics/NativeSemanticsView.nitro";

const swatches = [
  { value: "#0054C6", label: "Ocean" },
  { value: "#15803D", label: "Forest" },
  { value: "#0000FF80", label: "Cobalt", disabled: true },
  { value: "#9333EA80", label: "Orchid" },
];

// Android has no system color well, so the swatch radios are the whole control.
it("renders ColorPicker as swatch radios and reconciles agent and touch selections", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = colorPickerPrimitive.createApi();
  const sources: ActionSource[] = [];
  const radios = new Map<string, NativeSemanticsView>();
  let group: NativeSemanticsView | undefined;

  registerView("KitSemantics", ({ role, label }) => {
    const native = new NativeSemanticsView();
    if (role === "radio" && label) radios.set(label, native);
    if (role === "group" && label === "Accent color") group = native;
    return native;
  });

  function Example({ accept, disabled, supportsAlpha = false }: { accept: boolean; disabled?: boolean; supportsAlpha?: boolean }) {
    const [value, setValue] = useState("#0054C6");
    return (
      <AgentProvider registry={registry} route="catalog">
        <ColorPicker.Root
          label="Accent color"
          hint="Used for primary actions"
          value={value}
          disabled={disabled}
          supportsAlpha={supportsAlpha}
          swatches={swatches}
          api={api}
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
    // The swatch group carries the hint that iOS speaks on the color well.
    expect(group?.hint).toBe("Used for primary actions");
    expect(radios.get("Ocean")?.selected).toBe(true);
    expect(radios.get("Cobalt")?.disabled).toBe(true);

    const entry = agent.query({ role: "radiogroup", name: "Accent color" })[0];
    if (!entry) throw new Error("Missing mounted ColorPicker");
    expect(entry.value).toBe("#0054C6");

    // A refused touch keeps the committed swatch selected.
    radios.get("Forest")?.onActivate?.();
    await waitFor(() => expect(sources).toEqual(["user"]));
    expect(radios.get("Ocean")?.selected).toBe(true);
    expect(radios.get("Forest")?.selected).toBe(false);

    const setForest = [{ ref: entry.ref, action: "setColor", args: "#15803d" }];
    expect(await agent.act({ steps: setForest })).toEqual([{ status: "refused" }]);
    expect(
      await agent.act({ steps: [{ ref: entry.ref, action: "setColor", args: "#0000FF80" }] }),
    ).toEqual([{ status: "disabled" }]);

    await mounted.rerender(<Example accept />);
    radios.get("Orchid")?.onActivate?.();
    await waitFor(() => expect(agent.snapshot()[0]?.value).toBe("#9333EA"));
    expect(radios.get("Orchid")?.selected).toBe(true);

    expect(await agent.act({ steps: setForest })).toEqual([{ status: "accepted" }]);
    await waitFor(() => expect(radios.get("Forest")?.selected).toBe(true));

    await mounted.rerender(<Example accept disabled />);
    expect(radios.get("Ocean")?.disabled).toBe(true);
    expect(await agent.act({ steps: setForest })).toEqual([{ status: "disabled" }]);
    expect(sources).toEqual(["user", "agent", "user", "agent"]);
  } finally {
    await mounted.unmount();
    registerView("KitSemantics", () => new NativeSemanticsView());
  }
  expect(api.current).toBeUndefined();
});
