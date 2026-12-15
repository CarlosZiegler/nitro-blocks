import { expect, it, render } from "nitro-ui-harness";
import { isLiquidGlassSupported } from "nitro-ui-glass";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { CloseButton, closeButtonPrimitive, type CloseButtonVariant } from "nitro-blocks/close-button";
import type { ActionSource } from "nitro-blocks/core";
import { createTestDriver } from "nitro-blocks/testing";
import { defaultTokens, ThemeProvider } from "nitro-blocks/theme";
import { capturePressables, feedbackSettles } from "./pressable-hosts";

it("is a named dismiss button that presses once per touch, agent and API", async () => {
  const captured = capturePressables();
  try {
    const registry = createAgentRegistry();
    registry.setForeground("sheet");
    const agent = createTestDriver(registry);
    const api = closeButtonPrimitive.createApi();
    const sources: ActionSource[] = [];

    function example(disabled: boolean) {
      return (
        <AgentProvider registry={registry} route="sheet">
          <CloseButton.Root
            label="Close"
            api={api}
            disabled={disabled}
            onPress={(details) => {
              sources.push(details.source);
            }}
          />
        </AgentProvider>
      );
    }

    const mounted = await render(example(false));
    const host = captured.last();
    expect(host.label).toBe("Close");
    expect(host.role).toBe("button");
    expect(host.minimumHitSize).toBe(44);

    host.onPress?.(true);
    const entry = agent.query({ role: "button", name: "Close" })[0];
    if (!entry) throw new Error("Missing mounted CloseButton");
    expect(entry.component).toBe("CloseButton");
    const steps = [{ ref: entry.ref, action: "press" }];
    expect(await agent.act({ steps })).toEqual([{ status: "accepted" }]);
    expect(api.current?.press()).toBe("accepted");
    expect(sources).toEqual(["user", "agent", "api"]);

    await mounted.rerender(example(true));
    expect(host.disabled).toBe(true);
    expect(await agent.act({ steps })).toEqual([{ status: "disabled" }]);
    expect(sources).toEqual(["user", "agent", "api"]);

    await mounted.unmount();
    expect(api.current).toBeUndefined();
    expect(await agent.act({ steps })).toEqual([{ status: "stale-ref" }]);
  } finally {
    captured.restore();
  }
});

it("lets live glass answer the touch and scales the plain look", async () => {
  const captured = capturePressables();
  const { pressedScale } = defaultTokens.light.motion;
  try {
    function example(variant: CloseButtonVariant, glass: boolean) {
      return (
        <ThemeProvider scheme="light" glass={glass}>
          <CloseButton.Root label="Close" variant={variant} onPress={() => {}} />
        </ThemeProvider>
      );
    }
    const mounted = await render(example("glass", true));
    const host = captured.last();
    host.onPressedChange?.(true);
    await feedbackSettles(() => host.scale.x, isLiquidGlassSupported ? 1 : pressedScale);
    host.onPressedChange?.(false);
    await feedbackSettles(() => host.scale.x, 1);

    await mounted.rerender(example("glass", false));
    host.onPressedChange?.(true);
    await feedbackSettles(() => host.scale.x, pressedScale);
    host.onPressedChange?.(false);

    await mounted.rerender(example("plain", true));
    host.onPressedChange?.(true);
    await feedbackSettles(() => host.scale.x, pressedScale);
    host.onPressedChange?.(false);
    await feedbackSettles(() => host.scale.x, 1);
  } finally {
    captured.restore();
  }
});
