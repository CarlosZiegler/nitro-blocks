import { ExampleSupport } from "app-examplesupport";
import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { ScrollView, ScrollViewContent, View } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import { BottomActionBar, bottomActionBarPrimitive } from "nitro-blocks/bottom-action-bar";
import { Semantics } from "nitro-blocks/semantics";
import { createTestDriver } from "nitro-blocks/testing";
import { DockHost } from "../../../packages/nitro-blocks/src/native/layout/dock-bar-host";
import BottomActionBarDemo from "../src/demos/bottom-action-bar";

it("presses BottomActionBar only when it is ready", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = bottomActionBarPrimitive.createApi();
  const sources: ActionSource[] = [];

  function Example({ disabled, busy }: { disabled?: boolean; busy?: boolean }) {
    return (
      <AgentProvider registry={registry} route="catalog">
        <BottomActionBar.Root
          label="Checkout"
          price="$96"
          actionLabel="Pay"
          disabled={disabled}
          busy={busy}
          api={api}
          onAction={(details) => {
            sources.push(details.source);
          }}
        />
      </AgentProvider>
    );
  }

  const mounted = await render(<Example disabled />);
  const entry = agent.query({ name: "Checkout" })[0];
  if (!entry) throw new Error("Missing mounted BottomActionBar");
  const steps = [{ ref: entry.ref, action: "press" }];
  expect(await agent.act({ steps })).toEqual([{ status: "disabled" }]);
  expect(sources).toEqual([]);

  await mounted.rerender(<Example busy />);
  expect(await agent.act({ steps })).toEqual([{ status: "disabled" }]);

  await mounted.rerender(<Example />);
  expect(await agent.act({ steps })).toEqual([{ status: "accepted" }]);
  expect(sources).toEqual(["agent"]);
  expect(api.current?.press("api")).toBe("accepted");
  expect(sources).toEqual(["agent", "api"]);

  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(await agent.act({ steps })).toEqual([{ status: "stale-ref" }]);
});

it("exposes the updated checkout total as the demo bar's agent value", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <BottomActionBarDemo />
    </AgentProvider>,
  );

  try {
    const total = () => agent.query({ name: "Your order", role: "group" })[0]?.value;
    await waitFor(() => expect(total()).toBe("$21"));

    const [addService] = agent.query({ name: "Add a service", role: "button" });
    if (!addService) throw new Error("Missing add service button");
    expect(await agent.act({ steps: [{ ref: addService.ref, action: "press" }] })).toEqual([{ status: "accepted" }]);
    await waitFor(() => expect(total()).toBe("$27"));
  } finally {
    await mounted.unmount();
  }
});

it("reports native dock overlap through a transformed scroll ancestor", async () => {
  const support = new ExampleSupport();
  const changes: boolean[] = [];
  const scrollLabel = "Scroll fixture";
  const android = Platform.OS === "android";
  await render(
    <View layout={{ height: 360 }}>
      <Semantics
        label={scrollLabel}
        layout={{ height: 160, marginTop: 40 }}
        style={{ translateY: 30, scaleY: android ? 1.25 : 1 }}
      >
        <ScrollView contentInsetAdjustmentBehavior="never">
          <ScrollViewContent layout={{ height: 240 }} />
        </ScrollView>
      </Semantics>
      <DockHost
        layout={{ position: "absolute", top: android ? 330 : 250, left: 0, right: 0, height: 40 }}
        onOccludedChange={(occluded) => changes.push(occluded)}
      />
    </View>,
  );
  await waitFor(() => expect(changes.at(-1)).toBe(true));
  changes.length = 0;

  if (android) {
    // At rest the content ends at 350 dp; scrolling 80 dp moves it above the dock at 330 dp.
    expect(support.scrollWithListener(scrollLabel, 1)).toBe(true);
    await waitFor(() => expect(changes).toEqual([false]));
    expect(support.scrollWithListener(scrollLabel, 0)).toBe(true);
    await waitFor(() => expect(changes).toEqual([false, true]));
  } else {
    // At halfway the content ends at 270 pt; subtracting the 40 pt offset twice puts it at 230.
    support.scrollToFraction(0.5, false);
    support.scrollToFraction(1, false);
    await waitFor(() => expect(changes).toEqual([false]));
    support.scrollToFraction(0.5, false);
    await waitFor(() => expect(changes).toEqual([false, true]));
  }
});
