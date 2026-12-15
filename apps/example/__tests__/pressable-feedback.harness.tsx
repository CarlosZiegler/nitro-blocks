import { expect, it, render } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import {
  PressableFeedback,
  pressableFeedbackPrimitive,
  type PressFeedback,
} from "nitro-blocks/pressable-feedback";
import { createTestDriver } from "nitro-blocks/testing";
import { defaultTokens, ThemeProvider } from "nitro-blocks/theme";
import { capturePressables, feedbackSettles } from "./pressable-hosts";

it("speaks for its content as one button and presses once per touch, agent and API", async () => {
  const captured = capturePressables();
  try {
    const registry = createAgentRegistry();
    registry.setForeground("catalog");
    const agent = createTestDriver(registry);
    const api = pressableFeedbackPrimitive.createApi();
    const presses: ActionSource[] = [];
    const longPresses: ActionSource[] = [];

    function example(disabled: boolean) {
      return (
        <AgentProvider registry={registry} route="catalog">
          <PressableFeedback.Root
            label="Open album"
            hint="Shows the photos"
            api={api}
            disabled={disabled}
            onPress={(details) => presses.push(details.source)}
            onLongPress={(details) => longPresses.push(details.source)}
            longPressLabel="Show options"
          >
            <Text>{"Summer"}</Text>
          </PressableFeedback.Root>
        </AgentProvider>
      );
    }

    const mounted = await render(example(false));
    const host = captured.last();
    expect(host.label).toBe("Open album");
    expect(host.role).toBe("button");
    expect(host.hint).toBe("Shows the photos");
    expect(host.longPressLabel).toBe("Show options");
    expect(host.minimumHitSize).toBe(44);

    // Check source mapping for the bridge callbacks. The probe tests exercise UIKit delivery.
    host.onPress?.(true);
    host.onLongPress?.(true);
    const entry = agent.query({ role: "button", name: "Open album" })[0];
    if (!entry) throw new Error("Missing mounted PressableFeedback");
    expect(entry.actions).toEqual([
      { name: "press", confirm: false },
      { name: "longPress", confirm: false },
    ]);
    expect(await agent.act({ steps: [{ ref: entry.ref, action: "press" }] })).toEqual([
      { status: "accepted" },
    ]);
    expect(api.current?.press()).toBe("accepted");
    expect(api.current?.longPress("agent")).toBe("accepted");
    expect(presses).toEqual(["user", "agent", "api"]);
    expect(longPresses).toEqual(["user", "agent"]);

    await mounted.rerender(example(true));
    expect(host.disabled).toBe(true);
    expect(api.current?.press("user")).toBe("disabled");
    expect(await agent.act({ steps: [{ ref: entry.ref, action: "press" }] })).toEqual([
      { status: "disabled" },
    ]);
    expect(presses).toEqual(["user", "agent", "api"]);

    await mounted.unmount();
    expect(api.current).toBeUndefined();
    expect(await agent.act({ steps: [{ ref: entry.ref, action: "press" }] })).toEqual([
      { status: "stale-ref" },
    ]);
  } finally {
    captured.restore();
  }
});

it("animates the press natively and dims instantly under reduced motion", async () => {
  const captured = capturePressables();
  const { motion } = defaultTokens.light;
  try {
    function example(feedback: PressFeedback, reducedMotion: boolean) {
      return (
        <ThemeProvider scheme="light" reducedMotion={reducedMotion}>
          <PressableFeedback.Root label="Card" feedback={feedback} onPress={() => {}}>
            <Text>{"Card"}</Text>
          </PressableFeedback.Root>
        </ThemeProvider>
      );
    }

    const mounted = await render(example("scale", false));
    const host = captured.last();
    host.onPressedChange?.(true);
    await feedbackSettles(() => host.scale.x, motion.pressedScale);
    host.onPressedChange?.(false);
    await feedbackSettles(() => host.scale.x, 1);

    await mounted.rerender(example("opacity", false));
    host.onPressedChange?.(true);
    expect(host.opacity).toBeCloseTo(motion.pressedOpacity);
    host.onPressedChange?.(false);
    await feedbackSettles(() => host.opacity, 1);

    await mounted.rerender(example("scale", true));
    host.onPressedChange?.(true);
    await feedbackSettles(() => host.scale.x, 1);
    expect(host.opacity).toBeCloseTo(motion.pressedOpacity);
    host.onPressedChange?.(false);
    expect(host.opacity).toBeCloseTo(1);

    await mounted.rerender(example("none", false));
    host.onPressedChange?.(true);
    await feedbackSettles(() => host.scale.x, 1);
    expect(host.opacity).toBeCloseTo(1);
    host.onPressedChange?.(false);
  } finally {
    captured.restore();
  }
});
