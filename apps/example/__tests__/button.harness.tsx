import { expect, it, render, waitFor } from "nitro-ui-harness";
import { isLiquidGlassSupported } from "nitro-ui-glass";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Button, buttonPrimitive, type ButtonVariant } from "nitro-blocks/button";
import type { ActionSource } from "nitro-blocks/core";
import { createTestDriver } from "nitro-blocks/testing";
import { defaultTokens, ThemeProvider } from "nitro-blocks/theme";
import { capturePressables, feedbackSettles } from "./pressable-hosts";

it("attaches, presses once via the shared controller and refuses disabled presses", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = buttonPrimitive.createApi();
  const sources: ActionSource[] = [];

  function example(disabled: boolean) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <Button.Root
          label="Save"
          api={api}
          disabled={disabled}
          onPress={(details) => {
            sources.push(details.source);
          }}
        >
          <Button.Label>Save</Button.Label>
        </Button.Root>
      </AgentProvider>
    );
  }

  const mounted = await render(example(false));
  const entry = agent.query({ role: "button", name: "Save" })[0];
  if (!entry) throw new Error("Missing mounted Button");
  const steps = [{ ref: entry.ref, action: "press" }];
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }]);
  expect(api.current?.press()).toBe("accepted");
  expect(sources).toEqual(["agent", "api"]);
  await mounted.rerender(example(true));
  expect(await agent.act({ steps })).toEqual([{ status: "disabled" }]);
  expect(sources).toEqual(["agent", "api"]);
  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(await agent.act({ steps })).toEqual([{ status: "stale-ref" }]);
});

it("invalidates a pending native approval when its control unmounts", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  let presses = 0;
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <Button.Root
        label="Delete"
        variant="danger"
        onPress={() => {
          presses += 1;
        }}
        confirm={{ message: "Delete record?", approveLabel: "Delete", cancelLabel: "Cancel" }}
      />
    </AgentProvider>,
  );
  const entry = agent.snapshot()[0];
  if (!entry) throw new Error("Missing mounted Button");
  expect(entry.actions).toEqual([{ name: "press", confirm: true }]);
  const pending = registry.act({ steps: [{ ref: entry.ref, action: "press", approved: true }] });
  expect(presses).toBe(0);
  await mounted.unmount();
  expect(await pending).toEqual([{ status: "stale-ref" }]);
  expect(presses).toBe(0);
});

it("keeps destructive buttons discoverable without allowing agent presses", async () => {
  const captured = capturePressables();
  try {
    const registry = createAgentRegistry();
    registry.setForeground("catalog");
    const api = buttonPrimitive.createApi();
    const sources: ActionSource[] = [];
    for (const variant of ["danger", "danger-soft"] as const) {
      await render(
        <AgentProvider registry={registry} route="catalog">
          <Button.Root
            label="Delete"
            variant={variant}
            api={api}
            haptic="none"
            onPress={(details) => { sources.push(details.source); }}
          />
        </AgentProvider>,
      );
      const [entry] = registry.query({ role: "button", name: "Delete" });
      if (!entry) throw new Error("Missing mounted Button");
      expect(entry.state).toEqual({ disabled: false, busy: false });
      expect(entry.actions).toEqual([]);
      expect(await registry.act({ steps: [{ ref: entry.ref, action: "press" }] })).toEqual([
        { status: "unavailable" },
      ]);
      captured.last().onPress?.(true);
      expect(api.current?.press()).toBe("accepted");
    }
    expect(sources).toEqual(["user", "api", "user", "api"]);
  } finally {
    captured.restore();
  }
});

it("stays busy under one stable name while an async press runs, then accepts the next press", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = buttonPrimitive.createApi();
  let finish: () => void = () => {};
  let presses = 0;

  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <Button.Root
        label="Save"
        busyLabel="Saving"
        api={api}
        onPress={() => {
          presses += 1;
          return new Promise<void>((resolve) => {
            finish = resolve;
          });
        }}
      />
    </AgentProvider>,
  );
  const button = () => agent.query({ role: "button", name: "Save" })[0];
  const entry = button();
  if (!entry) throw new Error("Missing mounted Button");
  const steps = [{ ref: entry.ref, action: "press" }];

  expect(api.current?.press("user")).toBe("accepted");
  expect(api.current?.press("user")).toBe("disabled");
  expect(await agent.act({ steps })).toEqual([{ status: "disabled" }]);
  await waitFor(() => expect(button()?.state).toEqual({ disabled: false, busy: true }));
  expect(button()?.name).toBe("Save");
  expect(button()?.actions).toEqual([]);
  expect(presses).toBe(1);

  finish();
  await waitFor(() => expect(button()?.state).toEqual({ disabled: false, busy: false }));
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }]);
  expect(presses).toBe(2);

  await mounted.unmount();
  finish();
  expect(api.current).toBeUndefined();
});

it("ends the busy state after a failed press and leaves the failure with its handler", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = buttonPrimitive.createApi();
  const failure = new Error("Save failed");
  const handled: unknown[] = [];
  let fail: () => void = () => {};

  await render(
    <AgentProvider registry={registry} route="catalog">
      <Button.Root
        label="Save"
        api={api}
        onPress={() => {
          const work = new Promise<void>((_, reject) => {
            fail = () => reject(failure);
          });
          work.catch((error: unknown) => handled.push(error));
          return work;
        }}
      />
    </AgentProvider>,
  );
  const button = () => agent.query({ role: "button", name: "Save" })[0];
  expect(api.current?.press("user")).toBe("accepted");
  await waitFor(() => expect(button()?.state).toEqual({ disabled: false, busy: true }));
  fail();
  await waitFor(() => expect(button()?.state).toEqual({ disabled: false, busy: false }));
  expect(handled).toEqual([failure]);
  expect(api.current?.press("user")).toBe("accepted");
});

it("gives the native host one stable name while a touch press keeps it busy", async () => {
  const captured = capturePressables();
  try {
    const sources: ActionSource[] = [];
    let finish: () => void = () => {};
    await render(
      <Button.Root
        label="Save"
        busyLabel="Saving"
        icon="checkmark"
        haptic="none"
        onPress={(details) => {
          sources.push(details.source);
          return new Promise<void>((resolve) => {
            finish = resolve;
          });
        }}
      />,
    );
    const host = captured.last();
    expect(host.label).toBe("Save");
    expect(host.role).toBe("button");
    expect(host.busy).toBe(false);
    expect(host.minimumHitSize).toBe(44);

    host.onPress?.(true);
    await waitFor(() => expect(host.busy).toBe(true));
    expect(host.disabled).toBe(true);
    expect(host.busyLabel).toBe("Saving");
    expect(host.label).toBe("Save");
    host.onPress?.(true);
    expect(sources).toEqual(["user"]);

    finish();
    await waitFor(() => expect(host.busy).toBe(false));
    expect(host.disabled).toBe(false);
  } finally {
    captured.restore();
  }
});

it("scales solid variants and leaves live glass to answer the touch itself", async () => {
  const captured = capturePressables();
  const { pressedScale } = defaultTokens.light.motion;
  try {
    function example(variant: ButtonVariant, glass: boolean, reducedMotion = false, disabled = false) {
      return (
        <ThemeProvider scheme="light" glass={glass} reducedMotion={reducedMotion}>
          <Button.Root label="Continue" variant={variant} disabled={disabled} onPress={() => {}} />
        </ThemeProvider>
      );
    }
    const mounted = await render(example("primary", true));
    const host = captured.last();
    host.onPressedChange?.(true);
    await feedbackSettles(() => host.scale.x, pressedScale);
    host.onPressedChange?.(false);
    await feedbackSettles(() => host.scale.x, 1);

    await mounted.rerender(example("ghost", true));
    host.onPressedChange?.(true);
    await feedbackSettles(() => host.scale.x, pressedScale);
    host.onPressedChange?.(false);
    await feedbackSettles(() => host.scale.x, 1);

    await mounted.rerender(example("glass-prominent", true));
    const glass = captured.last();
    glass.onPressedChange?.(true);
    await feedbackSettles(() => glass.scale.x, isLiquidGlassSupported ? 1 : pressedScale);
    glass.onPressedChange?.(false);

    await mounted.rerender(example("glass-prominent", true, true));
    const reduced = captured.last();
    const { motion, opacity } = defaultTokens.light;
    reduced.onPressedChange?.(true);
    await feedbackSettles(() => reduced.scale.x, 1);
    expect(reduced.opacity).toBeCloseTo(motion.pressedOpacity);
    reduced.onPressedChange?.(false);
    expect(reduced.opacity).toBeCloseTo(1);

    await mounted.rerender(example("glass-prominent", true, true, true));
    reduced.onPressedChange?.(true);
    expect(reduced.opacity).toBeCloseTo(opacity.disabled);

    // The opaque fallback has no glass to react, so it scales like a solid button.
    await mounted.rerender(example("glass-prominent", false));
    const fallback = captured.last();
    fallback.onPressedChange?.(true);
    await feedbackSettles(() => fallback.scale.x, pressedScale);
    fallback.onPressedChange?.(false);
  } finally {
    captured.restore();
  }
});
