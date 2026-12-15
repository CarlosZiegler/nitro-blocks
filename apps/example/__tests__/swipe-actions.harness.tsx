import { Platform } from "nitro-ui-core";
import { ExampleSupport } from "app-examplesupport";
import { RangeSlider } from "nitro-blocks/range-slider";
import { useState } from "react";
import { registerView, View } from "nitro-ui-renderer";
import { createTheme, ThemeProvider } from "nitro-blocks/theme";
import { NativeSwipeActions } from "../../../packages/nitro-blocks/src/native/collections/NativeSwipeActions.nitro";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { ListRow } from "nitro-blocks/list-row";
import {
  SwipeActions,
  swipeActionsGroupPrimitive,
  swipeActionsPrimitive,
  type SwipeAction,
  type SwipeActionTrigger,
  type SwipeEdge,
} from "nitro-blocks/swipe-actions";
import { createTestDriver } from "nitro-blocks/testing";

const leading: SwipeAction[] = [
  { id: "unread", label: "Unread", icon: "envelope.badge", tone: "accent" },
];
const trailing: SwipeAction[] = [
  { id: "archive", label: "Archive", icon: "archivebox", tone: "accent" },
  { id: "delete", label: "Delete", icon: "trash", destructive: true },
];

it("mounts NativeSwipeActions, enforces group coordination, and collapses on destructive action", async () => {
  const hosts = new Map<string, NativeSwipeActions>();
  const collapsedIds: string[] = [];
  const actionsTriggered: [string, SwipeActionTrigger, string][] = [];
  const openEvents: [string, SwipeEdge][] = [];

  registerView("KitSwipeActions", ({ label }) => {
    const native = new NativeSwipeActions();
    const collapse = native.collapse.bind(native);
    Object.defineProperty(native, "collapse", {
      value(actionId: string) {
        collapsedIds.push(actionId);
        collapse(actionId);
      },
    });
    hosts.set(label, native);
    return native;
  });

  const groupApi = swipeActionsGroupPrimitive.createApi();
  const row1Api = swipeActionsPrimitive.createApi();
  const row2Api = swipeActionsPrimitive.createApi();

  const mounted = await render(
    <SwipeActions.Group api={groupApi}>
      <SwipeActions.Root
        label="Row 1"
        leading={leading}
        trailing={trailing}
        api={row1Api}
        onOpenChange={(edge) => openEvents.push(["Row 1", edge])}
        onAction={(id, details) => actionsTriggered.push([id, details.trigger, details.source])}
      >
        <ListRow.Root itemKey="row-1" label="Row 1" />
      </SwipeActions.Root>
      <SwipeActions.Root
        label="Row 2"
        leading={leading}
        trailing={trailing}
        api={row2Api}
        onOpenChange={(edge) => openEvents.push(["Row 2", edge])}
        onAction={(id, details) => actionsTriggered.push([id, details.trigger, details.source])}
      >
        <ListRow.Root itemKey="row-2" label="Row 2" />
      </SwipeActions.Root>
    </SwipeActions.Group>,
  );

  try {
    const host1 = hosts.get("Row 1");
    const host2 = hosts.get("Row 2");
    if (!host1 || !host2) throw new Error("Missing NativeSwipeActions hosts");

    // Opening row 1 then row 2 closes row 1 via the group coordinator.
    expect(row1Api.current?.open("trailing", "api")).toBe("accepted");
    expect(row2Api.current?.open("leading", "api")).toBe("accepted");
    expect(openEvents).toEqual([
      ["Row 1", "trailing"],
      ["Row 2", "leading"],
      ["Row 1", "none"],
    ]);

    // Group closeAll closes row 2.
    groupApi.current?.closeAll("api");
    expect(openEvents.at(-1)).toEqual(["Row 2", "none"]);

    // Full-swipe triggers leading[0] and closes.
    host1.onAction?.("unread", "full-swipe", "leading");
    expect(actionsTriggered).toEqual([["unread", "full-swipe", "user"]]);

    // Accessibility custom action triggers destructive delete and collapses smoothly.
    host1.onAction?.("delete", "accessibility", "trailing");
    expect(actionsTriggered.at(-1)).toEqual(["delete", "accessibility", "user"]);
    expect(collapsedIds).toEqual(["delete"]);
  } finally {
    await mounted.unmount();
    registerView("KitSwipeActions", () => new NativeSwipeActions());
  }
});

it("exposes SwipeActions to the agent registry and honors disabled and preventDefault", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("inbox");
  const agent = createTestDriver(registry);
  const triggered: string[] = [];

  function Example({
    disabled,
    blockDelete,
  }: {
    disabled?: boolean;
    blockDelete?: boolean;
  }) {
    const [edge, setEdge] = useState<SwipeEdge>("none");
    return (
      <AgentProvider registry={registry} route="inbox">
        <SwipeActions.Root
          label="Invoice #4082"
          leading={leading}
          trailing={trailing}
          openEdge={edge}
          onOpenChange={setEdge}
          disabled={disabled}
          onAction={(id, details) => {
            if (blockDelete && id === "delete") {
              details.preventDefault();
              return;
            }
            triggered.push(id);
          }}
        >
          <ListRow.Root itemKey="invoice-4082" label="Invoice #4082" />
        </SwipeActions.Root>
      </AgentProvider>
    );
  }

  const mounted = await render(<Example blockDelete />);
  const entry = agent.query({ role: "group", name: "Invoice #4082" })[0];
  if (!entry) throw new Error("Missing mounted SwipeActions agent control");

  expect(entry.options).toEqual([
    { key: "unread", name: "Unread" },
    { key: "archive", name: "Archive" },
    { key: "delete", name: "Delete" },
  ]);

  expect(await agent.act({ steps: [{ ref: entry.ref, action: "openTrailing" }] })).toEqual([
    { status: "accepted" },
  ]);
  await waitFor(() =>
    expect(agent.snapshot().find((item) => item.component === "SwipeActions")?.value).toBe(
      "trailing",
    ),
  );

  // Blocked destructive action returns refused.
  expect(
    await agent.act({ steps: [{ ref: entry.ref, action: "trigger", args: "delete" }] }),
  ).toEqual([{ status: "refused" }]);
  expect(triggered).toEqual([]);

  // Accepted non-destructive action runs and closes.
  expect(
    await agent.act({ steps: [{ ref: entry.ref, action: "trigger", args: "archive" }] }),
  ).toEqual([{ status: "accepted" }]);
  expect(triggered).toEqual(["archive"]);

  await mounted.rerender(<Example disabled />);
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "openLeading" }] })).toEqual([
    { status: "disabled" },
  ]);

  await mounted.unmount();
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "close" }] })).toEqual([
    { status: "stale-ref" },
  ]);
});


if (Platform.OS === "ios") {
  it("appends swipe actions to virtual thumbs and keeps child actions after disabling", async () => {
    const support = new ExampleSupport();
    const label = "Price filter, Minimum";
    function Example({ disabled }: { disabled: boolean }) {
      return (
        <SwipeActions.Root label="Price row" trailing={trailing} disabled={disabled}>
          <RangeSlider.Root label="Price filter" defaultValue={[20, 80]} />
        </SwipeActions.Root>
      );
    }
    const mounted = await render(<Example disabled />);
    try {
      await waitFor(() => {
        expect(support.accessibilityActionNames(label, "Child action")).toEqual(["Child action"]);
      });
      await mounted.rerender(<Example disabled={false} />);
      await waitFor(() => {
        expect(support.accessibilityActionNames(label)).toEqual(["Child action", "Archive", "Delete"]);
        expect(support.accessibilityActionNames("Price filter, Maximum")).toEqual(["Archive", "Delete"]);
      });
      await mounted.rerender(<Example disabled />);
      await waitFor(() => expect(support.accessibilityActionNames(label)).toEqual(["Child action"]));
    } finally {
      await mounted.unmount();
    }
  });
}

if (Platform.OS === "android") {
  it("collapses only the selected layout and resets against current row sizing", async () => {
    const api = swipeActionsPrimitive.createApi();
    const completed: string[] = [];
    let row: NativeSwipeActions | undefined;
    let neighbor: Pick<NativeSwipeActions, "getFrame"> | undefined;
    const captureNeighbor = (view: Pick<NativeSwipeActions, "getFrame"> | null) => {
      neighbor = view ?? undefined;
    };

    registerView("KitSwipeActions", () => (row = new NativeSwipeActions()));

    function Example({ height, neighborTop }: { height: number; neighborTop: number }) {
      return (
        <View layout={{ flexDirection: "row" }}>
          <View layout={{ width: 160 }}>
            <SwipeActions.Root
              label="Collapsing row"
              trailing={trailing}
              layout={{ height }}
              api={api}
              onCollapseComplete={(id) => completed.push(id)}
            >
              <ListRow.Root itemKey="collapsing" label="Collapsing row" />
            </SwipeActions.Root>
          </View>
          <View layout={{ width: 120, paddingTop: neighborTop }}>
            <View ref={captureNeighbor} layout={{ height: 48 }} />
          </View>
        </View>
      );
    }
    const mounted = await render(<Example height={56} neighborTop={80} />);
    try {
      await waitFor(() => {
        expect(row?.getFrame().height).toBe(56);
        expect(neighbor?.getFrame().y).toBe(80);
      });
      expect(api.current?.trigger("delete")).toBe("accepted");
      await waitFor(() => {
        expect(completed).toEqual(["delete"]);
        expect(row?.getFrame().height).toBe(0);
        expect(neighbor?.getFrame().y).toBe(80);
      });
      await mounted.rerender(<Example height={72} neighborTop={96} />);
      await waitFor(() => expect(neighbor?.getFrame().y).toBe(96));
      expect(api.current?.reset()).toBe("accepted");
      await waitFor(() => {
        expect(row?.getFrame().height).toBe(72);
        expect(neighbor?.getFrame().y).toBe(96);
      });
    } finally {
      await mounted.unmount();
      registerView("KitSwipeActions", () => new NativeSwipeActions());
    }
  });
}

it("applies swipe tray sizing from the theme and respects the explicit width", async () => {
  let host: NativeSwipeActions | undefined;
  registerView("KitSwipeActions", () => (host = new NativeSwipeActions()));
  const theme = createTheme({
    components: {
      swipeActions: { sizes: { lg: { action: { layout: { width: 96 } } } } },
    },
  });
  function Example({ actionWidth }: { actionWidth?: number }) {
    return (
      <ThemeProvider scheme="light" theme={theme}>
        <SwipeActions.Root label="Themed row" size="lg" trailing={trailing} actionWidth={actionWidth} />
      </ThemeProvider>
    );
  }
  const mounted = await render(<Example />);
  try {
    expect(host?.actionWidth).toBe(96);
    await mounted.rerender(<Example actionWidth={52} />);
    expect(host?.actionWidth).toBe(52);
  } finally {
    await mounted.unmount();
    registerView("KitSwipeActions", () => new NativeSwipeActions());
  }
});
