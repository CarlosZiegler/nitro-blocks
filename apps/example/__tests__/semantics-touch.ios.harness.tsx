import { useState } from "react";
import { expect, it, render, waitFor } from "nitro-ui-harness";
import { ScrollView, ScrollViewContent, Text } from "nitro-ui-renderer";
import { Accordion } from "nitro-blocks/accordion";
import { Button } from "nitro-blocks/button";
import { Card } from "nitro-blocks/card";
import { Chip } from "nitro-blocks/chip";
import type { ActionSource } from "nitro-blocks/core";
import { ListGroup, ListRow } from "nitro-blocks/list-row";
import { Semantics, type SemanticsProps } from "nitro-blocks/semantics";
import { defaultTokens, ThemeProvider } from "nitro-blocks/theme";
import { PressTrackerProbe } from "../../../packages/nitro-blocks/src/native/actions/PressTrackerProbe.nitro";

// A finger lands on a row's title or icon, not on its padding. Before the press tracker, those
// touches went to the passive child view and the row never opened.

it("opens a list row when the tap lands on its title inside a scroll view", async () => {
  const probe = new PressTrackerProbe();
  const opened: { row: string; source: ActionSource }[] = [];
  const edits: string[] = [];
  await render(
    <ThemeProvider scheme="light">
      <ScrollView layout={{ flex: 1 }}>
        <ScrollViewContent layout={{ padding: 16, gap: 16 }}>
          <ListGroup.Root header="Connectivity">
            {["Wi-Fi", "Bluetooth"].map((row) => (
              <ListGroup.Item
                key={row}
                itemKey={row}
                label={row}
                description="Home network"
                icon="wifi"
                accessory="chevron"
                onPress={(details) => {
                  opened.push({ row, source: details.source });
                }}
              />
            ))}
            <ListRow.Root itemKey="vpn" label="VPN" onPress={() => {
              opened.push({ row: "VPN", source: "user" });
            }}>
              <ListRow.Content>
                <ListRow.Title>VPN</ListRow.Title>
              </ListRow.Content>
              <ListRow.Trailing>
                <Button.Root label="Edit VPN" size="sm" onPress={() => {
                  edits.push("VPN");
                }} />
              </ListRow.Trailing>
            </ListRow.Root>
          </ListGroup.Root>
        </ScrollViewContent>
      </ScrollView>
    </ThemeProvider>,
  );
  await waitFor(() => expect(probe.tapSemantics("Bluetooth, Home network")).toBe("pressed"));
  await waitFor(() => expect(opened).toEqual([{ row: "Bluetooth", source: "user" }]));
  expect(probe.tapSemantics("Wi-Fi, Home network")).toBe("pressed");
  await waitFor(() => expect(opened).toHaveLength(2));
  expect(probe.tapSemantics("VPN")).toBe("pressed");
  await waitFor(() => expect(opened.map((entry) => entry.row)).toEqual(["Bluetooth", "Wi-Fi", "VPN"]));
  // The trailing button keeps its own touches and does not open the row.
  expect(edits).toEqual([]);
});

it("refuses a tap on a disabled row and on a read-only row", async () => {
  const probe = new PressTrackerProbe();
  const opened: string[] = [];
  await render(
    <ThemeProvider scheme="light">
      <ListGroup.Root>
        <ListGroup.Item itemKey="locked" label="Locked" disabled accessory="chevron" onPress={() => {
            opened.push("Locked");
          }} />
        <ListGroup.Item itemKey="version" label="Version" detail="1.0" />
      </ListGroup.Root>
    </ThemeProvider>,
  );
  // UIKit hit-testing skips a disabled control, so the touch never reaches the row.
  await waitFor(() => expect(probe.tapSemantics("Locked")).toMatch(/^covered/));
  expect(probe.tapSemantics("Version")).toBe("not-owned");
  // Give a wrongly delivered press the same turn a real one needs before asserting nothing ran.
  await new Promise<void>((resolve) => setTimeout(() => resolve(), 50));
  expect(opened).toEqual([]);
});

it("selects a choice row and expands an accordion item from a tap on their text", async () => {
  const probe = new PressTrackerProbe();
  const picks: string[] = [];
  const expanded: unknown[] = [];
  function Example() {
    const [size, setSize] = useState("Small");
    return (
      <ThemeProvider scheme="light">
        <ListGroup.Root header="Text size">
          {["Small", "Large"].map((key) => (
            <ListGroup.Item
              key={key}
              itemKey={key}
              label={key}
              variant="choice"
              selected={size === key}
              onSelect={() => {
                picks.push(key);
                setSize(key);
              }}
            />
          ))}
        </ListGroup.Root>
        <Accordion.Root label="Order details" onValueChange={(value) => {
          expanded.push(value);
        }}>
          <Accordion.Item itemKey="returns">
            <Accordion.Trigger>Returns</Accordion.Trigger>
            <Accordion.Content>
              <Text>Thirty days, free label.</Text>
            </Accordion.Content>
          </Accordion.Item>
        </Accordion.Root>
      </ThemeProvider>
    );
  }
  await render(<Example />);
  await waitFor(() => expect(probe.tapSemantics("Large")).toBe("pressed"));
  await waitFor(() => expect(picks).toEqual(["Large"]));
  expect(probe.tapSemantics("Returns")).toBe("pressed");
  await waitFor(() => expect(expanded).toEqual([["returns"]]));
});

it("presses a pressable card from a tap on its title", async () => {
  const probe = new PressTrackerProbe();
  const sources: ActionSource[] = [];
  await render(
    <ThemeProvider scheme="light">
      <Card.Root label="Weekly summary" onPress={(details) => {
        sources.push(details.source);
      }}>
        <Card.Header>
          <Card.Title>Weekly summary</Card.Title>
        </Card.Header>
      </Card.Root>
    </ThemeProvider>,
  );
  await waitFor(() => expect(probe.tapSemantics("Weekly summary")).toBe("pressed"));
  await waitFor(() => expect(sources).toEqual(["user"]));
});

it("tints the row behind a pressed accordion trigger and list row while their text stays at full opacity", async () => {
  const probe = new PressTrackerProbe();
  const highlight = defaultTokens.light.motion.highlightOpacity.toFixed(2);
  const dim = defaultTokens.light.motion.pressedOpacity.toFixed(2);
  await render(
    <ThemeProvider scheme="light">
      <Accordion.Root label="Order details">
        <Accordion.Item itemKey="returns">
          <Accordion.Trigger>Returns</Accordion.Trigger>
          <Accordion.Content>
            <Text>Thirty days, free label.</Text>
          </Accordion.Content>
        </Accordion.Item>
      </Accordion.Root>
      <ListGroup.Root header="Settings">
        <ListGroup.Item itemKey="wifi" label="Wi-Fi" onPress={() => {}} />
      </ListGroup.Root>
      <Chip.Root label="Filter" selectable />
    </ThemeProvider>,
  );
  await waitFor(() => expect(probe.pressLookSemantics("Returns", "tap")).toBe(`element:1.00 tint:${highlight}`));
  expect(probe.pressLookSemantics("Wi-Fi", "tap")).toBe(`element:1.00 tint:${highlight}`);
  // A compact chip still dims as a whole.
  expect(probe.pressLookSemantics("Filter", "tap")).toBe(`element:${dim} tint:0.00`);
});

it("restores the original opacity when a held semantics press changes appearance", async () => {
  const probe = new PressTrackerProbe();
  const label = "Change press appearance";
  const opacity = 0.8;
  const { pressedOpacity, highlightOpacity } = defaultTokens.light.motion;
  const resting = "element:0.80 tint:0.00";
  const dimmed = `element:${(opacity * pressedOpacity).toFixed(2)} tint:0.00`;
  const tinted = `element:0.80 tint:${highlightOpacity.toFixed(2)}`;
  const look = (phase: string) => probe.pressLookSemantics(label, phase);
  const example = (pressLook: SemanticsProps["pressLook"]) => (
    <ThemeProvider scheme="light">
      <Semantics role="button" label={label} pressLook={pressLook} style={{ opacity }} onActivate={() => {}}>
        <Text>{label}</Text>
      </Semantics>
    </ThemeProvider>
  );
  const mounted = await render(example("dim"));
  await waitFor(() => expect(look("read")).toBe(resting));
  expect(look("press")).toBe(dimmed);
  await mounted.rerender(example("highlight"));
  expect(look("read")).toBe(tinted);
  expect(look("release")).toBe(resting);

  expect(look("press")).toBe(tinted);
  await mounted.rerender(example("dim"));
  expect(look("read")).toBe(dimmed);
  await mounted.rerender(example("none"));
  expect(look("read")).toBe(resting);
  await mounted.rerender(example("dim"));
  expect(look("read")).toBe(dimmed);
  expect(look("release")).toBe(resting);
});
