import { ExampleSupport } from "app-examplesupport";
import { Platform } from "nitro-ui-core";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { ScrollView, ScrollViewContent, Text, View, type ViewRef } from "nitro-ui-renderer";
import { useState } from "react";
import { ThemeProvider } from "nitro-blocks/theme";
import { Tooltip, tooltipPrimitive } from "nitro-blocks/tooltip";
import { IconButton } from "nitro-blocks/icon-button";
import { Autocomplete, autocompletePrimitive } from "nitro-blocks/autocomplete";
import { NativeFloatingPanel, type FloatingGeometry } from "../../../packages/nitro-blocks/src/native/presentation/NativeFloatingPanel.nitro";
import { EditorProbe } from "../../../packages/nitro-blocks/src/native/editing/EditorProbe.nitro";
import { FloatingPanelHost } from "../../../packages/nitro-blocks/src/native/presentation/floating-panel";

type Snapshot = { visible: boolean; side: string; x: number; y: number; width: number; height: number; progress: number; anchorY: number; anchorBottom: number };
function read(panel: NativeFloatingPanel | null | undefined): Snapshot | undefined {
  return panel ? JSON.parse(panel.snapshot()) as Snapshot : undefined;
}
function enclosingPanel(row: ViewRef | null): NativeFloatingPanel | undefined {
  for (let view = row?.parent; view; view = view.parent) {
    if (view instanceof NativeFloatingPanel) return view;
  }
}

function activate(support: ExampleSupport, label: string) {
  return Platform.OS === "android"
    ? support.tapNativeView(label, 0.5)
    : support.activateAccessibilityElement(label);
}

const motion = { enterDuration: 0.3, enterDampingRatio: 0.86, exitDuration: 0.2, scale: 0.9, travel: 4, reduced: false };

function Example({ open, top, onGeometry, panelRef, ready }: {
  open: boolean;
  top?: number;
  ready: boolean;
  onGeometry(geometry: FloatingGeometry): void;
  panelRef(panel: NativeFloatingPanel | null): void;
}) {
  return (
    <View layout={{ flex: 1 }}>
      <View layout={top === undefined ? { flex: 1 } : { height: top }} />
      <AnchorAndPanel open={open} ready={ready} onGeometry={onGeometry} panelRef={panelRef} />
    </View>
  );
}

function AnchorAndPanel({ open, ready, onGeometry, panelRef }: {
  open: boolean;
  ready: boolean;
  onGeometry(geometry: FloatingGeometry): void;
  panelRef(panel: NativeFloatingPanel | null): void;
}) {
  const [anchor, setAnchor] = useState<ViewRef | null>(null);
  return (
    <>
      <View ref={setAnchor} layout={{ width: 120, height: 44, marginLeft: 40 }} style={{ background: "#3366FF" }} />
      <FloatingPanelHost
        ref={panelRef}
        open={open}
        ready={ready}
        anchor={anchor ?? undefined}
        placement="bottom"
        arrowSize={6}
        motion={motion}
        onGeometry={onGeometry}
        onDismiss={() => {}}
        layout={{ position: "absolute", width: 200, height: 120 }}
      >
        <Text>Suggestions</Text>
      </FloatingPanelHost>
    </>
  );
}

it("reports geometry, shows the panel under its anchor and hides it again", async () => {
  let panel: NativeFloatingPanel | null = null;
  const geometries: FloatingGeometry[] = [];
  const mounted = await render(<Example open={false} ready={false} top={120} onGeometry={(g) => geometries.push(g)} panelRef={(view) => { panel = view; }} />);
  await mounted.rerender(<Example open ready={false} top={120} onGeometry={(g) => geometries.push(g)} panelRef={(view) => { panel = view; }} />);
  await waitFor(() => {
    const geometry = geometries.at(-1);
    expect(geometry?.side).toBe("bottom");
    expect(geometry?.anchorWidth).toBeCloseTo(120, 0);
  });
  expect(read(panel)?.visible).toBe(false);
  await mounted.rerender(<Example open ready top={120} onGeometry={(g) => geometries.push(g)} panelRef={(view) => { panel = view; }} />);
  await waitFor(() => expect(read(panel)).toMatchObject({ visible: true, side: "bottom", progress: 1 }), { timeout: 4000 });
  const shown = read(panel)!;
  expect(shown.y).toBeGreaterThanOrEqual(shown.anchorBottom);
  // The bubble is the content plus the arrow, centered on the anchor and kept inside the screen.
  expect(shown.height).toBeCloseTo(126, 0);
  await mounted.rerender(<Example open={false} ready top={120} onGeometry={(g) => geometries.push(g)} panelRef={(view) => { panel = view; }} />);
  await waitFor(() => expect(read(panel)?.visible).toBe(false));
  await mounted.unmount();
});

it("flips above an anchor near the bottom of the screen", async () => {
  let panel: NativeFloatingPanel | null = null;
  const geometries: FloatingGeometry[] = [];
  const mounted = await render(<Example open ready onGeometry={(g) => geometries.push(g)} panelRef={(view) => { panel = view; }} />);
  await waitFor(() => expect(read(panel)?.visible).toBe(true));
  expect(geometries.at(-1)?.side).toBe("top");
  const shown = read(panel)!;
  expect(shown.y + shown.height).toBeLessThanOrEqual(shown.anchorY);
  await mounted.unmount();
});

it("opens a rich tooltip and activates its native action", async () => {
  const api = tooltipPrimitive.createApi();
  const support = new ExampleSupport();
  let content: ViewRef | null = null;
  const actions: string[] = [];
  const mounted = await render(
    <ThemeProvider scheme="light">
      <View layout={{ padding: 120 }}>
        <Tooltip.Root
          variant="rich"
          content="Archive conversation"
          actionLabel="Learn more"
          contentSlot={
            <>
              <View ref={(view) => { content = view; }}><Tooltip.Text /></View>
              <Tooltip.Action />
            </>
          }
          onAction={(details) => actions.push(details.source)}
          api={api}
        >
          <IconButton.Root label="Archive" icon="archivebox" onPress={() => {}} />
        </Tooltip.Root>
      </View>
    </ThemeProvider>,
  );
  await waitFor(() => expect(api.current?.open()).toBe("accepted"));
  await waitFor(() => expect(read(enclosingPanel(content))?.visible).toBe(true));
  expect(activate(support, "Learn more")).toBe(true);
  await waitFor(() => expect(actions).toEqual(["user"]));
  await mounted.unmount();
});

it("an autocomplete lists suggestions for a typed query and fills the field with the choice", async () => {
  const api = autocompletePrimitive.createApi();
  const probe = new EditorProbe();
  const support = new ExampleSupport();
  let suggestion: ViewRef | null = null;
  const edits: string[] = [];
  const chosen: (string | null)[] = [];
  const mounted = await render(
    <ThemeProvider scheme="light">
      <ScrollView>
        <ScrollViewContent layout={{ padding: 24, paddingTop: 120 }}>
          <Autocomplete.Root
            api={api}
            label="City"
            items={[
              { key: "ber", label: "Berlin", section: "Germany" },
              { key: "bre", label: "Bremen", section: "Germany" },
            ]}
            renderItem={(item) => (
              <View ref={(view) => { if (item.key === "bre") suggestion = view; }}>
                <Text>{item.label}</Text>
              </View>
            )}
            onInputValueChange={(text) => edits.push(text)}
            onValueChange={(key) => chosen.push(key)}
            clearLabel="Clear"
            loadingLabel="Loading"
            emptyLabel="No match"
            errorLabel="Failed"
            resultsLabel={(count) => `${count} cities`}
          />
        </ScrollViewContent>
      </ScrollView>
    </ThemeProvider>,
  );
  await waitFor(() => expect(api.current?.focus()).toBe("accepted"));
  expect(probe.type("Bre")).toBe(true);
  expect(probe.read().text).toBe("Bre");
  await waitFor(() => expect(edits).toEqual(["Bre"]));
  await waitFor(() => {
    expect(read(enclosingPanel(suggestion))).toMatchObject({ visible: true, progress: 1 });
  }, { timeout: 3000 });
  expect(activate(support, "Bremen")).toBe(true);
  await waitFor(() => {
    expect(chosen).toEqual(["bre"]);
    expect(probe.read().text).toBe("Bremen");
  });
  await mounted.unmount();
});
