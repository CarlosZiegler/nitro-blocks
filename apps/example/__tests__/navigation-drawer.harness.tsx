import { expect, it, render, waitFor } from "nitro-ui-harness";
import { Text, View } from "nitro-ui-renderer";
import { AgentProvider, createAgentRegistry } from "nitro-blocks/agent";
import { NavigationDrawer, navigationDrawerPrimitive } from "nitro-blocks/navigation-drawer";
import { ThemeProvider } from "nitro-blocks/theme";
import type { NativeDrawer } from "../../../packages/nitro-blocks/src/components/navigation-drawer/NativeDrawer.nitro";
import { DrawerHost, DrawerPanelHost } from "../../../packages/nitro-blocks/src/components/navigation-drawer/native-drawer";

type Snapshot = { progress: number; target: boolean; edge: string; mode: string; modal: boolean; scrim: number };
const read = (drawer: NativeDrawer | null): Snapshot | undefined => (drawer ? JSON.parse(drawer.snapshot()) as Snapshot : undefined);
const motion = (reduced: boolean) => ({ enterDuration: 0.3, enterDampingRatio: 0.86, exitDuration: 0.24, reduced });

function Example({ open, mode = "modal", side = "start", reduced = false, drawerRef, onEdge }: {
  open: boolean;
  mode?: "modal" | "dismissible" | "permanent";
  side?: "start" | "end";
  reduced?: boolean;
  drawerRef(drawer: NativeDrawer | null): void;
  onEdge?(right: boolean): void;
}) {
  return (
    <View layout={{ height: 500 }}>
      <DrawerHost
        ref={drawerRef}
        open={open}
        mode={mode}
        side={side}
        swipeToOpen
        edgeWidth={24}
        swipeToClose
        scrimColor={0x00000066}
        dismissOnScrimPress
        label="Mailboxes"
        motion={motion(reduced)}
        revision={0}
        onOpenRequest={() => {}}
        onEdge={onEdge ?? (() => {})}
        layout={{ flex: 1 }}
      >
        <View layout={{ flex: 1 }}><Text>Screen</Text></View>
        <DrawerPanelHost layout={{ position: "absolute", top: 0, bottom: 0, left: 0, width: 280 }} style={{ background: "#FFFFFF" }}>
          <Text>Inbox</Text>
        </DrawerPanelHost>
      </DrawerHost>
    </View>
  );
}

it("springs a modal panel open and closed, fading the scrim and trapping accessibility focus", async () => {
  let drawer: NativeDrawer | null = null;
  const edges: boolean[] = [];
  const bind = (view: NativeDrawer | null) => { drawer = view; };
  const mounted = await render(<Example open={false} drawerRef={bind} onEdge={(right) => edges.push(right)} />);
  await waitFor(() => expect(read(drawer)).toMatchObject({ progress: 0, edge: "left", modal: false }));
  expect(edges).toEqual([false]);
  await mounted.rerender(<Example open drawerRef={bind} />);
  await waitFor(() => expect(read(drawer)).toMatchObject({ progress: 1, target: true, modal: true, scrim: 1 }), { timeout: 4000 });
  await mounted.rerender(<Example open={false} drawerRef={bind} />);
  await waitFor(() => expect(read(drawer)).toMatchObject({ progress: 0, target: false, modal: false }), { timeout: 4000 });
  await mounted.unmount();
});

it("opens from the end edge with reduced motion", async () => {
  let drawer: NativeDrawer | null = null;
  const bind = (view: NativeDrawer | null) => { drawer = view; };
  const mounted = await render(<Example open={false} side="end" reduced drawerRef={bind} />);
  await waitFor(() => expect(read(drawer)?.edge).toBe("right"));
  await mounted.rerender(<Example open side="end" reduced drawerRef={bind} />);
  await waitFor(() => expect(read(drawer)?.progress).toBe(1), { timeout: 4000 });
  await mounted.unmount();
});

it("a permanent drawer is open without a modal trap", async () => {
  let drawer: NativeDrawer | null = null;
  const mounted = await render(<Example open={false} mode="permanent" drawerRef={(view) => { drawer = view; }} />);
  await waitFor(() => expect(read(drawer)).toMatchObject({ progress: 1, modal: false, mode: "permanent" }));
  await mounted.unmount();
});

it("the family opens through the agent and selects an item", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("route");
  const api = navigationDrawerPrimitive.createApi();
  const mounted = await render(
    <AgentProvider route="route" registry={registry}>
      <ThemeProvider scheme="light">
        <View layout={{ height: 500 }}>
          <NavigationDrawer.Root label="Mailboxes" mode="modal" safeArea={false} api={api} agentId="drawer"
            items={[{ key: "inbox", label: "Inbox", icon: "tray" }, { key: "sent", label: "Sent" }]}>
            <NavigationDrawer.Trigger label="Open mailboxes" />
          </NavigationDrawer.Root>
        </View>
      </ThemeProvider>
    </AgentProvider>,
  );
  await waitFor(() => expect(registry.query({ role: "navigation" })).toHaveLength(1));
  const [drawer] = registry.query({ role: "navigation" });
  expect(await registry.act({ steps: [{ ref: drawer!.ref, action: "open" }] })).toEqual([{ status: "accepted" }]);
  const [open] = registry.query({ role: "navigation" });
  expect(await registry.act({ steps: [{ ref: open!.ref, action: "select", args: "sent" }] })).toEqual([{ status: "accepted" }]);
  await waitFor(() => expect(registry.query({ role: "navigation" })[0]?.value).toBe("sent"));
  await mounted.unmount();
});
