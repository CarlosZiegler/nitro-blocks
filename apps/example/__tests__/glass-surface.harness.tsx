import { ExampleSupport } from "app-examplesupport";
import { Platform } from "nitro-ui-core";
import { expect, it, render, spyOn, waitFor } from "nitro-ui-harness";
import { Text, View, type ViewRef } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import type { ActionSource } from "nitro-blocks/core";
import { GlassSurface, Toolbar, toolbarActionPrimitive } from "nitro-blocks/glass-surface";
import { reduceTransparency } from "nitro-blocks/runtime/native/semantics/service.js";
import { createTestDriver } from "nitro-blocks/testing";
import { ThemeProvider } from "nitro-blocks/theme";

it("exposes toolbar actions as buttons sharing one press path, and refuses a disabled one", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const api = toolbarActionPrimitive.createApi();
  const sources: ActionSource[] = [];
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <ThemeProvider scheme="light">
        <Toolbar.Root>
          <Toolbar.Action symbol="chevron.left" label="Back" onPress={() => {}} />
          <Toolbar.Title subtitle="12 unread">Inbox</Toolbar.Title>
          <Toolbar.Group>
            <Toolbar.Action symbol="square.and.arrow.up" label="Share" api={api} onPress={(details) => {
              sources.push(details.source);
            }} />
            <Toolbar.Action symbol="trash" label="Delete" disabled onPress={() => {
              throw new Error("A disabled action must not run");
            }} />
          </Toolbar.Group>
        </Toolbar.Root>
      </ThemeProvider>
    </AgentProvider>,
  );
  expect(agent.snapshot().map((entry) => entry.name)).toEqual(["Back", "Share", "Delete"]);
  const share = agent.query({ role: "button", name: "Share" })[0];
  const remove = agent.query({ role: "button", name: "Delete" })[0];
  if (!share || !remove) throw new Error("Missing toolbar actions");
  expect(share.component).toBe("ToolbarAction");
  expect(await agent.act({ steps: [{ ref: share.ref, action: "press" }] })).toEqual([{ status: "accepted" }]);
  expect(api.current?.press()).toBe("accepted");
  expect(await agent.act({ steps: [{ ref: remove.ref, action: "press" }] })).toEqual([{ status: "disabled" }]);
  expect(sources).toEqual(["agent", "api"]);
  await mounted.unmount();
  expect(api.current).toBeUndefined();
});

it("keeps 44 pt actions in every size and in the opaque fallback", async () => {
  const frames: Record<string, ViewRef | null> = {};
  const capture = (key: string) => (view: ViewRef | null) => {
    frames[key] = view;
  };
  const mounted = await render(
    <ThemeProvider scheme="dark" reducedTransparency>
      <View layout={{ gap: 8 }}>
        {(["sm", "md", "lg"] as const).map((size) => (
          <View key={size} ref={capture(size)}>
            <Toolbar.Root size={size}>
              <Toolbar.Action symbol="chevron.left" label="Back" onPress={() => {}} />
              <Toolbar.Spacer />
              <Toolbar.Action label="Done" prominent onPress={() => {}} />
            </Toolbar.Root>
          </View>
        ))}
        <View ref={capture("bar")}>
          <Toolbar.Root bar variant="solid">
            <Toolbar.Action symbol="magnifyingglass" label="Search" onPress={() => {}} />
          </Toolbar.Root>
        </View>
        <View ref={capture("surface")}>
          <GlassSurface padding="md">
            <Text>Now playing</Text>
          </GlassSurface>
        </View>
      </View>
    </ThemeProvider>,
  );
  await waitFor(() => {
    // Frames snap to physical pixels, so at fractional densities (2.625x) sizes land within half a point.
    expect(frames.sm?.getFrame().height).toBeCloseTo(44, 0);
    expect(frames.md?.getFrame().height).toBeCloseTo(48, 0);
    expect(frames.lg?.getFrame().height).toBeCloseTo(52, 0);
    expect(frames.bar?.getFrame().height).toBeGreaterThanOrEqual(44);
    expect(frames.surface?.getFrame().height).toBeGreaterThan(24);
  });
  await mounted.unmount();
});

const iosIt = Platform.OS === "ios" ? it : it.skip;

iosIt("swaps mounted glass for the opaque fallback when Reduce Transparency changes", async () => {
  const support = new ExampleSupport();
  const snapshot = spyOn(reduceTransparency, "getSnapshot").mockReturnValue(false);
  const api = toolbarActionPrimitive.createApi();
  const mounted = await render(
    <ThemeProvider scheme="light" glass reducedTransparency={false}>
      <Toolbar.Root>
        <Toolbar.Action label="Share" api={api} onPress={() => {}} />
      </Toolbar.Root>
    </ThemeProvider>,
  );
  try {
    await waitFor(() => expect(support.directGlassCapsules()).toBe(1));

    snapshot.mockReturnValue(true);
    support.postReduceTransparencyChange();
    await waitFor(() => expect(support.directGlassCapsules()).toBe(0));
    expect(api.current?.press()).toBe("accepted");

    snapshot.mockReturnValue(false);
    support.postReduceTransparencyChange();
    await waitFor(() => expect(support.directGlassCapsules()).toBe(1));
  } finally {
    await mounted.unmount();
  }
});

iosIt("puts adjacent lone actions and groups directly in the UIKit glass container", async () => {
  const support = new ExampleSupport();
  const labels: string[] = [];
  const refs: { child?: ViewRef } = {};
  const mounted = await render(
    <ThemeProvider scheme="light" glass reducedTransparency={false}>
      <Toolbar.Root>
        <Toolbar.Leading>
          <Toolbar.Action label="Back" onPress={() => labels.push("Back")} />
        </Toolbar.Leading>
        <Toolbar.Trailing>
          <Toolbar.Action label="Done" prominent onPress={() => labels.push("Done")} />
          <Toolbar.Group>
            <Toolbar.Action label="Archive" onPress={() => labels.push("Archive")} />
          </Toolbar.Group>
        </Toolbar.Trailing>
        <View ref={(view) => { refs.child = view ?? undefined; }} layout={{ width: 1, height: 1 }} />
      </Toolbar.Root>
    </ThemeProvider>,
  );
  await waitFor(() => expect(support.directGlassCapsules()).toBe(3));
  const row = refs.child?.parent?.getFrameInWindow();
  if (!row) throw new Error("Missing toolbar container");
  expect(support.pressAt(row.x + 22, row.y + row.height / 2)).toBe(true);
  expect(labels).toEqual(["Back"]);
  await mounted.unmount();
});
