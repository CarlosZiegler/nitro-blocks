import { expect, it, render, waitFor } from "nitro-ui-harness";
import { isLiquidGlassSupported } from "nitro-ui-glass";
import { Text } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import { IconButton, iconButtonPrimitive, type IconButtonVariant } from "nitro-blocks/icon-button";
import { createTestDriver } from "nitro-blocks/testing";
import { defaultTokens, ThemeProvider } from "nitro-blocks/theme";
import { capturePressables, feedbackSettles } from "./pressable-hosts";

it("names a glyph-only action and presses it once through the shared button controller", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = iconButtonPrimitive.createApi();
  const sources: ActionSource[] = [];
  const tints: string[] = [];

  function example(agentId: string, busy: boolean, disabled = false, variant: IconButtonVariant = "tertiary") {
    return (
      <AgentProvider registry={registry} route="catalog">
        <IconButton.Root
          label="Delete draft"
          variant={variant}
          api={api}
          agentId={agentId}
          busy={busy}
          busyLabel="Deleting"
          disabled={disabled}
          icon={({ color, size }) => {
            tints.push(color);
            return (
              <Text color={color} fontSize={size}>
                {"x"}
              </Text>
            );
          }}
          onPress={(details) => {
            sources.push(details.source);
          }}
        />
      </AgentProvider>
    );
  }

  const mounted = await render(example("draft-1", false));
  const entry = agent.query({ role: "button", name: "Delete draft" })[0];
  if (!entry) throw new Error("Missing mounted IconButton");
  expect(entry.component).toBe("IconButton");
  expect(entry.actions).toEqual([{ name: "press", confirm: false }]);
  expect(tints.at(-1)).toBeDefined();
  const steps = [{ ref: entry.ref, action: "press" }];
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }]);
  expect(api.current?.press()).toBe("accepted");
  expect(sources).toEqual(["agent", "api"]);

  await mounted.rerender(example("draft-1", false, false, "danger"));
  expect(agent.query({ name: "Delete draft" })[0]?.actions).toEqual([]);
  expect(await agent.act({ steps })).toEqual([{ status: "unavailable" }]);
  expect(api.current?.press("user")).toBe("accepted");

  await mounted.rerender(example("draft-1", true));
  expect(agent.query({ name: "Delete draft" })[0]?.state).toEqual({ disabled: false, busy: true });
  expect(agent.query({ name: "Delete draft" })[0]?.actions).toEqual([]);
  expect(await agent.act({ steps })).toEqual([{ status: "disabled" }]);
  expect(api.current?.press("user")).toBe("disabled");

  await mounted.rerender(example("draft-1", false, true));
  expect(await agent.act({ steps })).toEqual([{ status: "disabled" }]);

  await mounted.rerender(example("draft-2", false));
  expect(await agent.act({ steps })).toEqual([{ status: "stale-ref" }]);
  expect(sources).toEqual(["agent", "api", "user"]);

  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(agent.snapshot()).toEqual([]);
});

it("keeps a destructive icon action behind the person's approval", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  let presses = 0;
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <IconButton.Root
        label="Delete account"
        variant="danger"
        confirm={{ message: "Delete the account?", approveLabel: "Delete", cancelLabel: "Cancel" }}
        onPress={() => {
          presses += 1;
        }}
      >
        <IconButton.Icon>
          <Text>{"x"}</Text>
        </IconButton.Icon>
      </IconButton.Root>
    </AgentProvider>,
  );
  const entry = agent.snapshot()[0];
  if (!entry) throw new Error("Missing mounted IconButton");
  expect(entry.actions).toEqual([{ name: "press", confirm: true }]);
  const pending = agent.act({ steps: [{ ref: entry.ref, action: "press" }] });
  expect(presses).toBe(0);
  await mounted.unmount();
  expect(await pending).toEqual([{ status: "stale-ref" }]);
  expect(presses).toBe(0);
});

it("keeps the native name stable and uses scale for ghost and opaque glass", async () => {
  const captured = capturePressables();
  const sources: ActionSource[] = [];
  const { pressedScale } = defaultTokens.light.motion;
  try {
    function example(variant: IconButtonVariant, glass: boolean, busy = false) {
      return (
        <ThemeProvider scheme="light" glass={glass}>
          <IconButton.Root
            label="Refresh"
            icon="ellipsis"
            variant={variant}
            busy={busy}
            busyLabel="Refreshing"
            onPress={(details) => { sources.push(details.source); }}
          />
        </ThemeProvider>
      );
    }

    const mounted = await render(example("ghost", true));
    const host = captured.last();
    expect(host.minimumHitSize).toBe(44);
    expect(host.label).toBe("Refresh");
    host.onPress?.(true);
    host.onPress?.(false);
    expect(sources).toEqual(["user", "user"]);
    host.onPressedChange?.(true);
    await feedbackSettles(() => host.scale.x, pressedScale);
    host.onPressedChange?.(false);

    await mounted.rerender(example("glass", true));
    host.onPressedChange?.(true);
    await feedbackSettles(() => host.scale.x, isLiquidGlassSupported ? 1 : pressedScale);
    host.onPressedChange?.(false);

    await mounted.rerender(example("glass", false));
    host.onPressedChange?.(true);
    await feedbackSettles(() => host.scale.x, pressedScale);
    host.onPressedChange?.(false);

    await mounted.rerender(example("glass", false, true));
    await waitFor(() => expect(host.busy).toBe(true));
    expect(host.disabled).toBe(true);
    expect(host.label).toBe("Refresh");
    expect(host.busyLabel).toBe("Refreshing");
  } finally {
    captured.restore();
  }
});
