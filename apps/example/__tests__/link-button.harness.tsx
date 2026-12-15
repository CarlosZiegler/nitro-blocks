import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import { LinkButton, linkButtonPrimitive } from "nitro-blocks/link-button";
import { createTestDriver } from "nitro-blocks/testing";
import { defaultTokens, ThemeProvider } from "nitro-blocks/theme";
import { capturePressables } from "./pressable-hosts";

it("is a link with a destination and a button with only an action", async () => {
  const captured = capturePressables();
  try {
    const registry = createAgentRegistry();
    registry.setForeground("sign-in");
    const agent = createTestDriver(registry);
    const api = linkButtonPrimitive.createApi();
    const sources: ActionSource[] = [];

    const href = "https://example.com/terms?signature=private-token#private-fragment";
    function example(agentDescription?: string) {
      return (
        <AgentProvider registry={registry} route="sign-in">
          <LinkButton.Root label="Forgot password?" api={api} onPress={(details) => sources.push(details.source)} />
          <LinkButton.Root
            label="Terms of Service"
            href={href}
            agentDescription={agentDescription}
            onPress={(details) => details.preventDefault()}
          />
        </AgentProvider>
      );
    }
    const mounted = await render(example());
    const [action, link] = captured.hosts.slice(-2);
    if (!action || !link) throw new Error("Missing native link hosts");
    expect(action.role).toBe("button");
    expect(action.label).toBe("Forgot password?");
    expect(link.role).toBe("link");
    expect(link.label).toBe("Terms of Service");

    action.onPress?.(true);
    const entry = agent.query({ role: "button", name: "Forgot password?" })[0];
    if (!entry) throw new Error("Missing mounted LinkButton");
    expect(await agent.act({ steps: [{ ref: entry.ref, action: "press" }] })).toEqual([
      { status: "accepted" },
    ]);
    expect(api.current?.press()).toBe("accepted");
    expect(sources).toEqual(["user", "agent", "api"]);

    const destination = agent.query({ role: "link", name: "Terms of Service" })[0];
    expect(destination?.value).toBeUndefined();
    expect(destination?.text).toBeUndefined();
    expect(JSON.stringify(agent.snapshot())).not.toContain(href);
    await mounted.rerender(example("Public policy page"));
    expect(agent.query({ text: "Public policy page" })[0]?.text).toBe("Public policy page");
    // The handler prevents the default, so nothing opens.
    link.onPress?.(true);
  } finally {
    captured.restore();
  }
});

it("keeps the disabled opacity when a held link is released after disabling", async () => {
  const captured = capturePressables();
  const { motion, opacity } = defaultTokens.light;
  try {
    const example = (disabled: boolean) => (
      <ThemeProvider scheme="light">
        <LinkButton.Root label="Read more" disabled={disabled} onPress={() => {}} />
      </ThemeProvider>
    );
    const mounted = await render(example(false));
    const host = captured.last();
    host.onPressedChange?.(true);
    expect(host.opacity).toBeCloseTo(motion.pressedOpacity);
    await mounted.rerender(example(true));
    host.onPressedChange?.(false);
    expect(host.opacity).toBeCloseTo(opacity.disabled);
  } finally {
    captured.restore();
  }
});

it("reports a destination no app can open instead of throwing", async () => {
  const captured = capturePressables();
  try {
    const failures: unknown[] = [];
    const api = linkButtonPrimitive.createApi();
    await render(
      <LinkButton.Root
        label="Broken destination"
        href="nitroui-example-missing://open"
        api={api}
        onOpenError={(error) => failures.push(error)}
      />,
    );
    expect(captured.last().role).toBe("link");
    expect(api.current?.press("user")).toBe("accepted");
    await waitFor(() => expect(failures.length).toBe(1), { timeout: 5000 });
  } finally {
    captured.restore();
  }
});

it("refuses presses while disabled", async () => {
  const captured = capturePressables();
  try {
    let presses = 0;
    const api = linkButtonPrimitive.createApi();
    await render(
      <LinkButton.Root
        label="Show more"
        disabled
        api={api}
        onPress={() => {
          presses += 1;
        }}
      />,
    );
    expect(captured.last().disabled).toBe(true);
    expect(api.current?.press("user")).toBe("disabled");
    expect(presses).toBe(0);
  } finally {
    captured.restore();
  }
});
