import { useLayoutEffect, useState } from "react";
import { createListDataSource, List, Text, View, type ListRenderers } from "nitro-ui-renderer";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { AgentProvider, createAgentRegistry } from "nitroui-kit/agent";
import { PersistentSheet, persistentSheetPrimitive, type PersistentSheetChangeDetails } from "nitroui-kit/persistent-sheet";
import { createTestDriver } from "nitroui-kit/testing";
import { ThemeProvider } from "nitroui-kit/theme";
import { PersistentSheetProbe } from "../../../packages/nitroui-kit/src/native/persistent-sheet/PersistentSheetProbe.nitro";

const HEIGHT = 700;
const PEEK = 120;
const LABEL = "Places";
const labels = ["Collapsed", "Half height", "Full height"];
type Rows = { row: number };

function Example({
  onChange,
  decline,
  reducedMotion = false,
  api,
}: {
  onChange(index: number, details: PersistentSheetChangeDetails): void;
  decline?: PersistentSheetChangeDetails["reason"];
  reducedMotion?: boolean;
  api?: ReturnType<typeof persistentSheetPrimitive.createApi>;
}) {
  const [index, setIndex] = useState(0);
  const [source] = useState(() => createListDataSource<Rows>());
  useLayoutEffect(() => {
    source.replaceData(Array.from({ length: 40 }, (_, row) => ({ key: `row-${row}`, type: "row" as const, data: row })), false);
  }, [source]);
  const renderers: ListRenderers<Rows> = {
    row: ({ item }) => (
      <View layout={{ height: 56, justifyContent: "center", paddingHorizontal: 16 }}>
        <Text>{`Place ${item.data}`}</Text>
      </View>
    ),
  };
  return (
    <ThemeProvider scheme="light" reducedMotion={reducedMotion}>
      <View layout={{ height: HEIGHT }}>
        <PersistentSheet.Root
          label={LABEL}
          handleLabel="Sheet grabber"
          detentLabels={labels}
          expandLabel="Expand sheet"
          collapseLabel="Collapse sheet"
          value={index}
          api={api}
          agentId="places"
          onValueChange={(next, details) => {
            onChange(next, details);
            if (details.reason !== decline) setIndex(next);
          }}
        >
          <View layout={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} />
          <PersistentSheet.Follow>
            <View layout={{ width: 44, height: 44 }} />
          </PersistentSheet.Follow>
          <PersistentSheet.Scrim />
          <PersistentSheet.Content>
            <PersistentSheet.Handle />
            <PersistentSheet.Title>Places nearby</PersistentSheet.Title>
            <List layout={{ flex: 1 }} dataSource={source} renderers={renderers} estimatedItemSize={56} />
          </PersistentSheet.Content>
        </PersistentSheet.Root>
      </View>
    </ThemeProvider>
  );
}

const probe = new PersistentSheetProbe();
const rest = async (index: number, height: number) =>
  waitFor(() => {
    const sample = probe.sample(LABEL);
    expect(sample?.index).toBe(index);
    expect(sample?.moving).toBe(false);
    expect(sample?.height).toBeCloseTo(height, 0);
  });

it("rests at its detents, lets touches through above it and moves followers natively", async () => {
  const changes: string[] = [];
  const api = persistentSheetPrimitive.createApi();
  const onChange = (index: number, details: PersistentSheetChangeDetails) =>
    changes.push(`${index}:${details.source}:${details.reason}`);
  const mounted = await render(<Example onChange={onChange} api={api} />);
  await rest(0, PEEK);
  expect(probe.passesThrough(LABEL, 20)).toBe(true);
  expect(probe.follower(LABEL, "ride")?.translation).toBeCloseTo(-PEEK, 0);

  expect(api.current?.snapTo(1)).toBe("requested");
  await rest(1, HEIGHT / 2);
  expect(probe.passesThrough(LABEL, 20)).toBe(true);
  expect(probe.follower(LABEL, "ride")).toEqual({ translation: -HEIGHT / 2, opacity: 1, interactive: true });
  expect(probe.follower(LABEL, "scrim")).toEqual({ translation: 0, opacity: 0, interactive: false });

  // A fast upward release from the handle skips nothing it should not: half to full.
  expect(probe.drag(LABEL, [-20, -60, -120], -900, false)).toBe(true);
  await rest(2, HEIGHT);
  expect(probe.follower(LABEL, "ride")?.opacity).toBe(0);
  expect(probe.follower(LABEL, "ride")?.interactive).toBe(false);
  expect(probe.follower(LABEL, "scrim")).toEqual({ translation: 0, opacity: 1, interactive: true });

  // A tap on the scrim lowers the sheet one detent.
  expect(probe.tapScrim(LABEL)).toBe(true);
  await rest(1, HEIGHT / 2);
  expect(changes).toEqual(["1:api:command", "2:user:drag", "1:user:scrim"]);
  await mounted.unmount();
});

it("hands a drag between the list and the sheet", async () => {
  const mounted = await render(<Example onChange={() => {}} />);
  await rest(0, PEEK);
  // Below the highest detent, a drag that starts on the list moves the sheet and holds the list.
  probe.drag(LABEL, [-40, -120, -200], -100, true);
  await waitFor(() => expect(probe.sample(LABEL)?.moving).toBe(false));
  expect(probe.sample(LABEL)?.index).toBeGreaterThan(0);
  expect(probe.listOffset(LABEL)).toBeCloseTo(0, 0);

  probe.drag(LABEL, [-100, -400], -1200, true);
  await rest(2, HEIGHT);
  // At the top, the list scrolls while it can.
  probe.setListOffset(LABEL, 300);
  probe.drag(LABEL, [40, 100], 0, true);
  await rest(2, HEIGHT);
  expect(probe.listOffset(LABEL)).toBeCloseTo(200, 0);
  // Pulled down from its top, the sheet follows in the same gesture.
  probe.setListOffset(LABEL, 0);
  probe.drag(LABEL, [60, 160, 260], 900, true);
  await waitFor(() => {
    expect(probe.sample(LABEL)?.moving).toBe(false);
    expect(probe.sample(LABEL)?.index).toBeLessThan(2);
  });
  expect(probe.listOffset(LABEL)).toBeCloseTo(0, 0);
  await mounted.unmount();
});

it("steps through detents with the handle, escape and the agent, and returns when declined", async () => {
  const registry = createAgentRegistry();
  registry.setForeground("catalog");
  const agent = createTestDriver(registry);
  const changes: string[] = [];
  const onChange = (index: number, details: PersistentSheetChangeDetails) =>
    changes.push(`${index}:${details.source}:${details.reason}`);
  const mounted = await render(
    <AgentProvider registry={registry} route="catalog">
      <Example onChange={onChange} decline="drag" />
    </AgentProvider>,
  );
  await rest(0, PEEK);
  expect(probe.escape(LABEL)).toBe(false);
  expect(probe.adjustHandle(LABEL, "increment")).toBe(true);
  await rest(1, HEIGHT / 2);
  expect(probe.adjustHandle(LABEL, "activate")).toBe(true);
  await rest(2, HEIGHT);
  expect(probe.escape(LABEL)).toBe(true);
  await rest(0, PEEK);

  // The owner declines drags: the sheet goes back to the committed detent.
  probe.drag(LABEL, [-100, -250], -300, false);
  await rest(0, PEEK);

  const entry = agent.query({ role: "sheet", name: LABEL })[0];
  if (!entry) throw new Error("Missing mounted PersistentSheet");
  expect(entry.value).toBe("Collapsed");
  expect(await agent.act({ steps: [{ ref: entry.ref, action: "expand" }] })).toEqual([{ status: "accepted" }]);
  await rest(2, HEIGHT);
  expect(agent.snapshot().find((item) => item.ref === entry.ref)?.value).toBe("Full height");
  expect(changes).toEqual([
    "1:user:accessibility",
    "2:user:accessibility",
    "0:user:escape",
    "1:user:drag",
    "2:agent:command",
  ]);
  await mounted.unmount();
});

it("settles without a spring when motion is reduced", async () => {
  const api = persistentSheetPrimitive.createApi();
  const mounted = await render(<Example onChange={() => {}} api={api} reducedMotion />);
  await rest(0, PEEK);
  api.current?.expand();
  await waitFor(() => expect(probe.sample(LABEL)?.index).toBe(2));
  expect(probe.sample(LABEL)?.moving).toBe(false);
  expect(probe.sample(LABEL)?.height).toBeCloseTo(HEIGHT, 0);
  await mounted.unmount();
});
