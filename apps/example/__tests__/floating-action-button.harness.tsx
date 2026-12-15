import { expect, it, render, waitFor } from "nitro-ui-harness";
import { isLiquidGlassSupported } from "nitro-ui-glass";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import {
  FloatingActionButton,
  floatingActionButtonPrimitive,
} from "nitro-blocks/floating-action-button";
import { createTestDriver } from "nitro-blocks/testing";
import { defaultTokens, ThemeProvider } from "nitro-blocks/theme";
import { capturePressables, feedbackSettles } from "./pressable-hosts";

it("presses once per touch, agent and API and stays named while busy", async () => {
  const captured = capturePressables();
  try {
    const registry = createAgentRegistry();
    registry.setForeground("inbox");
    const agent = createTestDriver(registry);
    const api = floatingActionButtonPrimitive.createApi();
    const sources: ActionSource[] = [];
    let finish: () => void = () => {};

    await render(
      <AgentProvider registry={registry} route="inbox">
        <FloatingActionButton.Root
          label="New message"
          busyLabel="Sending"
          icon="square.and.pencil"
          api={api}
          onPress={(details) => {
            sources.push(details.source);
            if (details.source !== "user") return;
            return new Promise<void>((resolve) => {
              finish = resolve;
            });
          }}
        />
      </AgentProvider>,
    );
    const host = captured.last();
    expect(host.label).toBe("New message");
    expect(host.role).toBe("button");

    host.onPress?.(true);
    await waitFor(() => expect(host.busy).toBe(true));
    expect(host.busyLabel).toBe("Sending");
    expect(host.label).toBe("New message");
    expect(api.current?.press()).toBe("disabled");
    finish();
    await waitFor(() => expect(host.busy).toBe(false));

    const entry = agent.query({ role: "button", name: "New message" })[0];
    if (!entry) throw new Error("Missing mounted FloatingActionButton");
    expect(entry.component).toBe("FloatingActionButton");
    expect(await agent.act({ steps: [{ ref: entry.ref, action: "press" }] })).toEqual([
      { status: "accepted" },
    ]);
    expect(api.current?.press()).toBe("accepted");
    expect(sources).toEqual(["user", "agent", "api"]);
  } finally {
    captured.restore();
  }
});

it("answers the touch with glass when it is live and scales the solid fallback", async () => {
  const captured = capturePressables();
  const { pressedScale } = defaultTokens.light.motion;
  try {
    function example(glass: boolean) {
      return (
        <ThemeProvider scheme="light" glass={glass}>
          <FloatingActionButton.Root label="Add" icon="plus" onPress={() => {}} />
        </ThemeProvider>
      );
    }
    const mounted = await render(example(true));
    const host = captured.last();
    host.onPressedChange?.(true);
    await feedbackSettles(() => host.scale.x, isLiquidGlassSupported ? 1 : pressedScale);
    host.onPressedChange?.(false);

    await mounted.rerender(example(false));
    host.onPressedChange?.(true);
    await feedbackSettles(() => host.scale.x, pressedScale);
    host.onPressedChange?.(false);
    await feedbackSettles(() => host.scale.x, 1);
  } finally {
    captured.restore();
  }
});
