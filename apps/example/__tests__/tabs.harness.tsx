import { ExampleSupport } from "app-examplesupport";
import { useEffect, useState } from "react";
import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Application, registerView, Text, View, type ViewRef } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { Button } from "nitro-blocks/button";
import type { ActionSource } from "nitro-blocks/core";
import { createTestDriver } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";
import { Tabs, tabsPrimitive } from "nitro-blocks/tabs";

const items = [
  { key: "overview", label: "Overview" },
  { key: "activity", label: "Activity" },
  { key: "settings", label: "Settings", disabled: true },
];

it("selects, advances and refuses disabled tabs through the shared controller", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = tabsPrimitive.createApi();
  const sources: ActionSource[] = [];

  function Owner() {
    const [selected, setSelected] = useState("overview");
    return (
      <Tabs.Root
        items={items}
        value={selected}
        api={api}
        onValueChange={(value, details) => {
          sources.push(details.source);
          setSelected(value);
        }}
      >
        <Tabs.List />
        <Tabs.Panel tab="overview">
          <Text>Unread threads stay in this panel.</Text>
        </Tabs.Panel>
        <Tabs.Panel tab="activity">
          <Text>Delivery events stay in this panel.</Text>
        </Tabs.Panel>
      </Tabs.Root>
    );
  }

  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <Owner />
      </ThemeProvider>
    </AgentProvider>,
  );
  const group = agent.query({ role: "group", name: "Overview" })[0];
  if (!group) throw new Error("Missing mounted Tabs");
  expect(agent.query({ role: "tab" }).map((entry) => entry.name)).toEqual(["Overview", "Activity", "Settings"]);
  // The owner re-renders with the new value, so the agent sees the change settle.
  expect(await agent.act({ steps: [{ ref: group.ref, action: "select", args: "activity" }] })).toEqual([
    { status: "accepted" },
  ]);
  expect(agent.query({ role: "group" })[0]?.value).toBe("activity");
  expect(agent.query({ role: "tab", name: "Activity" })[0]?.state?.selected).toBe(true);
  expect(api.current?.next()).toBe("unavailable");
  expect(api.current?.previous()).toBe("requested");
  await waitFor(() => expect(agent.query({ role: "group" })[0]?.value).toBe("overview"));
  expect(await agent.act({ steps: [{ ref: group.ref, action: "select", args: "settings" }] })).toEqual([
    { status: "unavailable" },
  ]);
  const activity = agent.query({ role: "tab", name: "Activity" })[0];
  if (!activity) throw new Error("Missing Activity tab");
  expect(await agent.act({ steps: [{ ref: activity.ref, action: "select" }] })).toEqual([{ status: "accepted" }]);
  expect(sources).toEqual(["agent", "api", "agent"]);
  await mounted.unmount();
  expect(api.current).toBeUndefined();
  expect(await agent.act({ steps: [{ ref: group.ref, action: "select", args: "activity" }] })).toEqual([
    { status: "stale-ref" },
  ]);
});

it("keeps every native tab target at least 44 pt as selection changes", async () => {
  const views: Record<string, ViewRef | null> = {};
  const api = tabsPrimitive.createApi();
  const mounted = await render(
    <ThemeProvider scheme="dark" reducedMotion>
      <Tabs.Root items={items} variant="underline" api={api}>
        <Tabs.List>
          {items.map((tab) => (
            <Tabs.Tab tab={tab} key={tab.key}>
              <View
                ref={(view) => {
                  views[tab.key] = view;
                }}
              >
                <Tabs.Label>{tab.label}</Tabs.Label>
              </View>
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.Root>
    </ThemeProvider>,
  );
  const expectTabTargets = () => {
    for (const { key } of items) {
      expect(views[key]?.parent?.getFrame().height).toBeGreaterThanOrEqual(44);
      expect(views[key]?.parent?.getFrame().width).toBeGreaterThanOrEqual(44);
    }
  };
  await waitFor(expectTabTargets);
  expect(api.current?.select("activity")).toBe("accepted");
  await waitFor(expectTabTargets);
  expect(api.current?.select("settings")).toBe("unavailable");
  await mounted.unmount();
});

it("lays out scrollable tabs beyond the viewport and keeps panel state across switches", async () => {
  const api = tabsPrimitive.createApi();
  const strip = Array.from({ length: 10 }, (_, index) => ({
    key: String(index),
    label: `Section ${index + 1}`,
  }));
  const frames: { last?: ViewRef } = {};
  const lifecycle: string[] = [];

  function StatefulPanel() {
    useEffect(() => {
      lifecycle.push("mount");
      return () => {
        lifecycle.push("unmount");
      };
    }, []);
    return <Text>First section</Text>;
  }

  const mounted = await render(
    <ThemeProvider scheme="light" reducedMotion>
      <View layout={{ width: 280 }}>
        <Tabs.Root items={strip} scrollable defaultValue="0" api={api}>
          <Tabs.List>
            {strip.map((tab) => (
              <Tabs.Tab tab={tab} key={tab.key}>
                <View
                  ref={(view) => {
                    if (tab.key === "9") frames.last = view ?? undefined;
                  }}
                >
                  <Tabs.Label>{tab.label}</Tabs.Label>
                </View>
              </Tabs.Tab>
            ))}
          </Tabs.List>
          <Tabs.Panel tab="0">
            <StatefulPanel />
          </Tabs.Panel>
          <Tabs.Panel tab="9">
            <Text>Last section</Text>
          </Tabs.Panel>
        </Tabs.Root>
      </View>
    </ThemeProvider>,
  );
  await waitFor(() => {
    expect(frames.last?.getFrameInWindow().x).toBeGreaterThan(280);
    expect(lifecycle).toEqual(["mount"]);
  });
  if (Platform.OS === "ios") {
    const support = new ExampleSupport();
    support.scrollToFraction(1, true);
    await waitFor(() => {
      expect(frames.last?.getFrameInWindow().x).toBeGreaterThan(0);
      expect(frames.last?.getFrameInWindow().x).toBeLessThan(280);
    });
  }
  expect(api.current?.select("9")).toBe("accepted");
  expect(api.current?.previous()).toBe("accepted");
  expect(api.current?.select("0")).toBe("accepted");
  expect(lifecycle).toEqual(["mount"]);
  await mounted.unmount();
  expect(lifecycle).toEqual(["mount", "unmount"]);
});

it("reconciles an uncontrolled removal and clears a controlled indicator until the owner selects again", async () => {
  const support = Platform.OS === "ios" ? new ExampleSupport() : undefined;
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = tabsPrimitive.createApi();
  const changes: string[] = [];
  const remaining = [items[0]!, { key: "help", label: "Help" }];
  const example = (remove: boolean, value?: string) => (
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light" reducedMotion>
        <Tabs.Root
          items={remove ? remaining : items}
          label="Sections"
          defaultValue="activity"
          value={value}
          api={api}
          onValueChange={(selected) => changes.push(selected)}
        />
      </ThemeProvider>
    </AgentProvider>
  );
  const group = () => agent.query({ role: "group", name: "Sections" })[0];
  const mounted = await render(example(false));
  if (support) await waitFor(() => expect(support.firstSiblingWidth("Overview")).toBeGreaterThan(0));
  await mounted.rerender(example(true));
  expect(group()?.value).toBe("overview");
  expect(changes).toEqual([]);
  expect(api.current?.next()).toBe("accepted");
  expect(group()?.value).toBe("help");
  expect(changes).toEqual(["help"]);

  await mounted.rerender(example(true, "activity"));
  if (support) await waitFor(() => expect(support.firstSiblingWidth("Overview")).toBe(0));
  expect(group()?.value).toBe("activity");
  expect(api.current?.next()).toBe("requested");
  expect(changes).toEqual(["help", "overview"]);
  await mounted.rerender(example(true, "overview"));
  if (support) await waitFor(() => expect(support.firstSiblingWidth("Overview")).toBeGreaterThan(0));
  await mounted.unmount();
});

it("re-renders an uncontrolled selection and reports requested when the owner keeps the value", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = tabsPrimitive.createApi();
  let selected = "overview";

  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <Tabs.Root items={items} api={api}>
          <Tabs.List />
          <Tabs.Panel tab="overview">
            <Button.Root label="Overview action" onPress={() => {}} />
          </Tabs.Panel>
          <Tabs.Panel tab="activity">
            <Button.Root label="Activity action" onPress={() => {}} />
          </Tabs.Panel>
        </Tabs.Root>
      </ThemeProvider>
    </AgentProvider>,
  );

  expect(agent.query({ role: "button", name: "Overview action" })).toHaveLength(1);
  expect(agent.query({ role: "button", name: "Activity action" })).toHaveLength(0);
  expect(api.current?.select("activity")).toBe("accepted");
  expect(agent.query({ role: "group" })[0]?.value).toBe("activity");
  await waitFor(() => {
    expect(agent.query({ role: "button", name: "Overview action" })).toHaveLength(0);
    expect(agent.query({ role: "button", name: "Activity action" })).toHaveLength(1);
  });

  function controlled() {
    return (
      <AgentProvider registry={registry} route="catalog">
        <ThemeProvider scheme="light">
          <Tabs.Root
            items={items}
            value={selected}
            api={api}
            onValueChange={(value) => {
              selected = value;
            }}
          >
            <Tabs.List />
            <Tabs.Panel tab="overview">
              <Button.Root label="Overview action" onPress={() => {}} />
            </Tabs.Panel>
            <Tabs.Panel tab="activity">
              <Button.Root label="Activity action" onPress={() => {}} />
            </Tabs.Panel>
          </Tabs.Root>
        </ThemeProvider>
      </AgentProvider>
    );
  }

  await mounted.rerender(controlled());
  selected = "overview";
  await mounted.rerender(controlled());
  expect(api.current?.select("activity")).toBe("requested");
  await mounted.rerender(controlled());
  expect(agent.query({ role: "group" })[0]?.value).toBe("activity");
  expect(agent.query({ role: "button", name: "Activity action" })).toHaveLength(1);

  let frozen = "overview";
  await mounted.rerender(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <Tabs.Root
          items={items}
          value={frozen}
          api={api}
          onValueChange={() => {}}
        >
          <Tabs.List />
          <Tabs.Panel tab="overview">
            <Button.Root label="Overview action" onPress={() => {}} />
          </Tabs.Panel>
          <Tabs.Panel tab="activity">
            <Button.Root label="Activity action" onPress={() => {}} />
          </Tabs.Panel>
        </Tabs.Root>
      </ThemeProvider>
    </AgentProvider>,
  );
  expect(api.current?.select("activity")).toBe("requested");
  expect(agent.query({ role: "group" })[0]?.value).toBe("overview");
  expect(agent.query({ role: "button", name: "Overview action" })).toHaveLength(1);
  expect(agent.query({ role: "button", name: "Activity action" })).toHaveLength(0);
  await mounted.unmount();
});

/** Records the tab indicator: the one absolute, non-interactive plain view a tab strip mounts. */
function captureIndicators() {
  const indicators: ViewRef[] = [];
  registerView("View", (props) => {
    const view = Application.createView();
    if (props?.isUserInteractionEnabled === false && props?.layout?.position === "absolute") {
      indicators.push(view);
    }
    return view;
  });
  return {
    last() {
      const indicator = indicators.at(-1);
      if (!indicator) throw new Error("No tab indicator was mounted.");
      return indicator;
    },
    restore() {
      registerView("View", () => Application.createView());
    },
  };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const rapid = [
  { key: "a", label: "Inbox" },
  { key: "b", label: "Archive" },
  { key: "c", label: "Sent" },
];

function rapidTabs(
  variant: "pill" | "underline",
  api: ReturnType<typeof tabsPrimitive.createApi>,
  views: Record<string, ViewRef | null>,
  reducedMotion = false,
) {
  return (
    <ThemeProvider scheme="light" reducedMotion={reducedMotion}>
      <Tabs.Root items={rapid} variant={variant} api={api}>
        <Tabs.List>
          {rapid.map((tab) => (
            <Tabs.Tab tab={tab} key={tab.key}>
              <View
                ref={(view) => {
                  views[tab.key] = view;
                }}
              >
                <Tabs.Label>{tab.label}</Tabs.Label>
              </View>
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.Root>
    </ThemeProvider>
  );
}

function centerOf(view: { getFrameInWindow(): { x: number; width: number } } | null | undefined) {
  const frame = view?.getFrameInWindow();
  if (!frame) throw new Error("Missing view");
  return frame.x + frame.width / 2;
}

it("redirects one indicator spring through a rapid A→B→C→A and settles under the last tab", async () => {
  const captured = captureIndicators();
  try {
    for (const variant of ["pill", "underline"] as const) {
      const api = tabsPrimitive.createApi();
      const views: Record<string, ViewRef | null> = {};
      const mounted = await render(rapidTabs(variant, api, views));
      const under = (key: string) =>
        expect(Math.abs(centerOf(captured.last()) - centerOf(views[key]?.parent))).toBeLessThan(1);
      await waitFor(() => under("a"));

      // Each selection lands while the previous spring (0.3 s) is still moving.
      expect(api.current?.select("b")).toBe("accepted");
      await sleep(40);
      expect(api.current?.select("c")).toBe("accepted");
      await sleep(40);
      const visible = centerOf(captured.last());
      expect(visible).toBeGreaterThan(centerOf(views.a?.parent));
      expect(api.current?.select("a")).toBe("accepted");
      await waitFor(() => under("a"));
      // No earlier animator is left to pull the marker away once the last spring has settled.
      await sleep(600);
      under("a");
      await mounted.unmount();
    }
  } finally {
    captured.restore();
  }
});

it("places the indicator at once when reduced motion turns on mid-spring", async () => {
  const captured = captureIndicators();
  try {
    const api = tabsPrimitive.createApi();
    const views: Record<string, ViewRef | null> = {};
    const mounted = await render(rapidTabs("pill", api, views));
    await waitFor(() =>
      expect(Math.abs(centerOf(captured.last()) - centerOf(views.a?.parent))).toBeLessThan(1),
    );
    expect(api.current?.select("c")).toBe("accepted");
    await sleep(30);
    await mounted.rerender(rapidTabs("pill", api, views, true));
    // One frame for the stopped animation to leave the screen; the spring itself runs 0.3 s.
    await sleep(40);
    expect(Math.abs(centerOf(captured.last()) - centerOf(views.c?.parent))).toBeLessThan(1);
    await mounted.unmount();
  } finally {
    captured.restore();
  }
});
